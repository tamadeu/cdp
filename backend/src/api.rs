use crate::{AppState, crypto::sha256_hex, db::tenant_tx, error::AppError, vtex};
use axum::{
    Json, Router,
    extract::{FromRequestParts, Path, Query, State},
    http::{StatusCode, header, request::Parts},
    routing::{get, post},
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

type ApiResult = Result<Json<Value>, AppError>;
const PAGE_SIZE: i64 = 50;

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/v1/me", get(me))
        .route("/v1/sources", get(list_sources).post(create_source))
        .route("/v1/sources/{id}/sync", post(sync_now))
        .route("/v1/customers", get(list_customers))
        .route("/v1/customers/{id}", get(get_customer))
        .route("/v1/field-rules", get(list_rules).put(save_rule))
        .route("/v1/reviews", get(list_reviews))
        .route("/v1/reviews/{id}", post(decide_review))
        .with_state(state)
}

/// Empresa dona da chave enviada em `Authorization: Bearer`.
pub struct Tenant(Uuid);

impl FromRequestParts<AppState> for Tenant {
    type Rejection = AppError;
    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let key = parts.headers.get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok()?.strip_prefix("Bearer "))
            .ok_or(AppError::Unauthorized)?;
        let tenant: Option<Uuid> = sqlx::query_scalar("SELECT authenticate($1)")
            .bind(sha256_hex(key.as_bytes())).fetch_one(&state.pool).await?;
        tenant.map(Tenant).ok_or(AppError::Unauthorized)
    }
}

async fn me(State(s): State<AppState>, Tenant(t): Tenant) -> ApiResult {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let name: String = sqlx::query_scalar("SELECT name FROM tenants WHERE id = $1")
        .bind(t).fetch_one(&mut *tx).await?;
    Ok(Json(json!({ "name": name })))
}

async fn list_sources(State(s): State<AppState>, Tenant(t): Tenant) -> ApiResult {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let rows: Value = sqlx::query_scalar(
        "SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'name', s.name,
                  'next_run', q.run_after, 'last_run', to_jsonb(r) - 'tenant_id') ORDER BY s.name), '[]')
           FROM sources s
           LEFT JOIN sync_queue q ON q.tenant_id = s.tenant_id AND q.source_id = s.id
           LEFT JOIN LATERAL (SELECT * FROM sync_runs r WHERE r.tenant_id = s.tenant_id AND r.source_id = s.id
                               ORDER BY r.id DESC LIMIT 1) r ON true
          WHERE s.tenant_id = $1")
        .bind(t).fetch_one(&mut *tx).await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct NewSource {
    name: String,
    /// Início da carga de pedidos; padrão: dois anos atrás.
    start_date: Option<DateTime<Utc>>,
    #[serde(flatten)]
    credentials: vtex::Credentials,
}

async fn create_source(
    State(s): State<AppState>, Tenant(t): Tenant, Json(body): Json<NewSource>,
) -> Result<(StatusCode, Json<Value>), AppError> {
    if body.name.trim().is_empty() {
        return Err(AppError::BadRequest("informe um nome".into()));
    }
    let checked = async { vtex::Client::new(body.credentials.clone(), s.vtex_base_url.as_deref())?.check().await };
    checked.await.map_err(|e| AppError::BadRequest(format!("{e:#}")))?;

    let id = Uuid::new_v4();
    let sealed = s.crypto.encrypt(t, id, &serde_json::to_vec(&body.credentials)?)?;
    let cursor = vtex::Cursor { start_date: body.start_date, ..Default::default() };
    let mut tx = tenant_tx(&s.pool, t).await?;
    sqlx::query("INSERT INTO sources (tenant_id, id, kind, name, credentials_enc, sync_cursor)
                 VALUES ($1, $2, 'vtex', $3, $4, $5)")
        .bind(t).bind(id).bind(body.name.trim()).bind(sealed).bind(serde_json::to_value(cursor)?)
        .execute(&mut *tx).await?;
    sqlx::query("INSERT INTO sync_queue (tenant_id, source_id) VALUES ($1, $2)")
        .bind(t).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id }))))
}

async fn sync_now(State(s): State<AppState>, Tenant(t): Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, AppError> {
    let done = sqlx::query("UPDATE sync_queue SET run_after = now() WHERE tenant_id = $1 AND source_id = $2")
        .bind(t).bind(id).execute(&s.pool).await?;
    if done.rows_affected() == 0 { return Err(AppError::NotFound) }
    Ok(StatusCode::ACCEPTED)
}

#[derive(Deserialize)]
struct CustomerQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    page: i64,
}

async fn list_customers(State(s): State<AppState>, Tenant(t): Tenant, Query(p): Query<CustomerQuery>) -> ApiResult {
    let term = p.q.trim().to_lowercase();
    // CPF e telefone podem vir com pontuação.
    let digits: String = term.chars().filter(char::is_ascii_digit).collect();
    let digits = if term.chars().any(|c| c.is_alphabetic() || c == '@') { String::new() } else { digits };
    let mut tx = tenant_tx(&s.pool, t).await?;
    let mut rows: Vec<Value> = sqlx::query_scalar(
        "WITH page AS (
           SELECT c.id, c.created_at FROM customers c
            WHERE c.tenant_id = $1
              AND EXISTS (SELECT 1 FROM identity_links l WHERE l.tenant_id = $1 AND l.customer_id = c.id
                AND l.ended_at IS NULL AND ($2 = '' OR EXISTS (
                  SELECT 1 FROM profile_fields f WHERE f.tenant_id = $1 AND f.profile_id = l.profile_id
                     AND ((f.field IN ('name','email') AND strpos(lower(f.value), $2) > 0)
                       OR (f.field IN ('cpf','phone') AND $3 <> '' AND strpos(f.value, $3) > 0)))))
            ORDER BY c.created_at DESC, c.id LIMIT $4 OFFSET $5)
         SELECT jsonb_build_object('id', p.id,
             'fields', (SELECT coalesce(jsonb_object_agg(field, value), '{}') FROM customer_fields f
                         WHERE f.tenant_id = $1 AND f.customer_id = p.id),
             'sources', (SELECT coalesce(jsonb_agg(DISTINCT s.kind), '[]') FROM identity_links l
                           JOIN source_profiles sp ON sp.tenant_id = $1 AND sp.id = l.profile_id
                           JOIN sources s ON s.tenant_id = $1 AND s.id = sp.source_id
                          WHERE l.tenant_id = $1 AND l.customer_id = p.id AND l.ended_at IS NULL))
           FROM page p ORDER BY p.created_at DESC, p.id")
        .bind(t).bind(&term).bind(&digits).bind(PAGE_SIZE + 1).bind(p.page.clamp(0, 100_000) * PAGE_SIZE)
        .fetch_all(&mut *tx).await?;
    let has_more = rows.len() as i64 > PAGE_SIZE;
    rows.truncate(PAGE_SIZE as usize);
    Ok(Json(json!({ "items": rows, "has_more": has_more })))
}

async fn get_customer(State(s): State<AppState>, Tenant(t): Tenant, Path(id): Path<Uuid>) -> ApiResult {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let row: Option<Value> = sqlx::query_scalar(
        "WITH links AS (SELECT * FROM identity_links WHERE tenant_id = $1 AND customer_id = $2 AND ended_at IS NULL)
         SELECT jsonb_build_object('id', c.id,
           'fields', (SELECT coalesce(jsonb_agg(to_jsonb(f) - 'tenant_id' - 'customer_id' ORDER BY field), '[]')
                        FROM customer_fields f WHERE f.tenant_id = $1 AND f.customer_id = $2),
           'consents', (SELECT coalesce(jsonb_agg(to_jsonb(k) - 'tenant_id' - 'customer_id' ORDER BY channel), '[]')
                        FROM customer_consents k WHERE k.tenant_id = $1 AND k.customer_id = $2),
           'profiles', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'source', s.name,
                          'external_id', p.external_id, 'rule', l.rule, 'linked_at', l.linked_at,
                          'fields', (SELECT coalesce(jsonb_object_agg(field, value), '{}') FROM profile_fields f
                                      WHERE f.tenant_id = $1 AND f.profile_id = p.id)) ORDER BY l.id), '[]')
                        FROM links l JOIN source_profiles p ON p.tenant_id = $1 AND p.id = l.profile_id
                        JOIN sources s ON s.tenant_id = $1 AND s.id = p.source_id),
           'totals', (SELECT jsonb_build_object('orders', count(*), 'amount_cents', coalesce(sum(e.amount_cents), 0))
                        FROM links l JOIN events e ON e.tenant_id = $1 AND e.profile_id = l.profile_id
                       WHERE e.type = 'order_paid' AND NOT EXISTS (SELECT 1 FROM events x
                         WHERE x.tenant_id = $1 AND x.type = 'order_canceled'
                           AND x.dedup_key = replace(e.dedup_key, 'order_paid:', 'order_canceled:'))),
           'events', (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY occurred_at DESC), '[]') FROM (
                        SELECT e.id, e.type, e.occurred_at, e.amount_cents, e.properties
                          FROM links l JOIN events e ON e.tenant_id = $1 AND e.profile_id = l.profile_id
                         ORDER BY e.occurred_at DESC LIMIT 100) e))
           FROM customers c WHERE c.tenant_id = $1 AND c.id = $2")
        .bind(t).bind(id).fetch_optional(&mut *tx).await?;
    row.map(Json).ok_or(AppError::NotFound)
}

async fn list_rules(State(s): State<AppState>, Tenant(t): Tenant) -> ApiResult {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let rows: Value = sqlx::query_scalar(
        "SELECT coalesce(jsonb_object_agg(field, sources), '{}') FROM (
           SELECT field, jsonb_agg(source_id ORDER BY priority) AS sources
             FROM field_rules WHERE tenant_id = $1 GROUP BY field) r")
        .bind(t).fetch_one(&mut *tx).await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct RuleBody {
    field: String,
    /// Fontes em ordem de prioridade; vazio = o dado mais recente vence.
    source_ids: Vec<Uuid>,
}

async fn save_rule(State(s): State<AppState>, Tenant(t): Tenant, Json(b): Json<RuleBody>) -> Result<StatusCode, AppError> {
    if !matches!(b.field.as_str(), "cpf" | "name" | "email" | "phone") {
        return Err(AppError::BadRequest("campo desconhecido".into()));
    }
    let mut tx = tenant_tx(&s.pool, t).await?;
    sqlx::query("DELETE FROM field_rules WHERE tenant_id = $1 AND field = $2")
        .bind(t).bind(&b.field).execute(&mut *tx).await?;
    sqlx::query(
        "INSERT INTO field_rules (tenant_id, field, source_id, priority)
         SELECT $1, $2, x.id, min(x.n) FROM unnest($3::uuid[]) WITH ORDINALITY x(id, n)
           JOIN sources s ON s.tenant_id = $1 AND s.id = x.id GROUP BY x.id")
        .bind(t).bind(&b.field).bind(&b.source_ids).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_reviews(State(s): State<AppState>, Tenant(t): Tenant) -> ApiResult {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let rows: Value = sqlx::query_scalar(
        "SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at,
             'customer', (SELECT jsonb_build_object('id', l.customer_id, 'fields', (
                 SELECT coalesce(jsonb_object_agg(field, value), '{}') FROM customer_fields f
                  WHERE f.tenant_id = $1 AND f.customer_id = l.customer_id))
                FROM identity_links l WHERE l.tenant_id = $1 AND l.profile_id = r.profile_id AND l.ended_at IS NULL),
             'candidate', jsonb_build_object('id', r.customer_id, 'fields', (
                 SELECT coalesce(jsonb_object_agg(field, value), '{}') FROM customer_fields f
                  WHERE f.tenant_id = $1 AND f.customer_id = r.customer_id))) ORDER BY r.id), '[]')
           FROM (SELECT * FROM match_reviews WHERE tenant_id = $1 AND status = 'open' ORDER BY id LIMIT 50) r")
        .bind(t).fetch_one(&mut *tx).await?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct Decision {
    merge: bool,
}

async fn decide_review(
    State(s): State<AppState>, Tenant(t): Tenant, Path(id): Path<i64>, Json(d): Json<Decision>,
) -> Result<StatusCode, AppError> {
    let mut tx = tenant_tx(&s.pool, t).await?;
    let found: bool = sqlx::query_scalar("SELECT decide_review($1, $2)")
        .bind(id).bind(d.merge).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    if found { Ok(StatusCode::NO_CONTENT) } else { Err(AppError::NotFound) }
}
