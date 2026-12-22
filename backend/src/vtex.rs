//! Conector VTEX: clientes do Master Data (entidade CL) e pedidos (OMS).
use crate::{AppState, db, ingest::{self, Event, Scope}};
use anyhow::{Context, Result, anyhow, bail};
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use futures::{StreamExt, TryStreamExt};
use reqwest::{Response, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration as StdDuration;

const MAX_PAGES: i64 = 30; // limite da VTEX na listagem de pedidos
const PER_PAGE: &str = "100";
const DETAIL_CONCURRENCY: usize = 5;
/// Pedidos mudam de status depois de criados; esta janela é relida a cada sincronização.
const REREAD_DAYS: i64 = 30;
const CUSTOMER_FIELDS: &str = "id,userId,email,firstName,lastName,document,documentType,\
homePhone,phone,isNewsletterOptIn,createdIn,updatedIn";

#[derive(Clone, Serialize, Deserialize)]
pub struct Credentials {
    pub account: String,
    pub app_key: String,
    pub app_token: String,
}

/// Ponto de retomada, salvo em sources.sync_cursor.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Cursor {
    /// Primeira data da carga inicial de pedidos.
    pub start_date: Option<DateTime<Utc>>,
    pub orders_until: Option<DateTime<Utc>>,
    pub customers_since: Option<DateTime<Utc>>,
}

pub struct Client {
    http: reqwest::Client,
    base: String,
    credentials: Credentials,
}

impl Client {
    pub fn new(credentials: Credentials, base_override: Option<&str>) -> Result<Self> {
        // A conta entra no endereço: sem esta checagem, seria possível apontar para outro servidor.
        let valid = !credentials.account.is_empty()
            && credentials.account.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        if !valid {
            bail!("nome da conta VTEX inválido");
        }
        let base = match base_override {
            Some(b) => b.to_owned(),
            None => format!("https://{}.vtexcommercestable.com.br", credentials.account),
        };
        let http = reqwest::Client::builder()
            .timeout(StdDuration::from_secs(60))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Self { http, base, credentials })
    }

    /// Repete em limite de uso (429), erro do servidor ou falha de rede.
    async fn get(&self, path: &str, query: &[(&str, &str)]) -> Result<Response> {
        let mut wait = StdDuration::from_secs(1);
        for attempt in 1..=6 {
            let result = self.http.get(format!("{}{path}", self.base)).query(query)
                .header("X-VTEX-API-AppKey", &self.credentials.app_key)
                .header("X-VTEX-API-AppToken", &self.credentials.app_token)
                .header("Accept", "application/json")
                .send().await;
            let retry_after = match result {
                Ok(r) if r.status().is_success() => return Ok(r),
                Ok(r) if matches!(r.status(), StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) =>
                    bail!("a VTEX recusou a chave ou falta permissão ({}) em {path}", r.status()),
                Ok(r) if r.status() == StatusCode::TOO_MANY_REQUESTS || r.status().is_server_error() => {
                    if attempt == 6 { bail!("VTEX respondeu {} em {path}", r.status()) }
                    r.headers().get("retry-after").and_then(|v| v.to_str().ok()?.parse::<u64>().ok())
                }
                Ok(r) => bail!("VTEX respondeu {} em {path}", r.status()),
                Err(e) if attempt == 6 => return Err(e).context("sem conexão com a VTEX"),
                Err(_) => None,
            };
            tokio::time::sleep(retry_after.map_or(wait, |s| StdDuration::from_secs(s.min(120)))).await;
            wait *= 2;
        }
        unreachable!()
    }

    async fn list_orders(&self, from: DateTime<Utc>, to: DateTime<Utc>, page: i64) -> Result<OrderPage> {
        let filter = format!("creationDate:[{} TO {}]", iso(from), iso(to));
        let page = page.to_string();
        Ok(self.get("/api/oms/pvt/orders", &[
            ("orderBy", "creationDate,asc"), ("per_page", PER_PAGE), ("page", &page), ("f_creationDate", &filter),
        ]).await?.json().await?)
    }

    /// Confere chave e permissões nas duas APIs usadas.
    pub async fn check(&self) -> Result<()> {
        let now = Utc::now();
        self.list_orders(now - Duration::hours(1), now, 1).await?;
        self.get("/api/dataentities/CL/search", &[("_fields", "id")]).await?;
        Ok(())
    }
}

#[derive(Deserialize)]
struct OrderPage {
    list: Vec<Value>,
    paging: Paging,
}
#[derive(Deserialize)]
struct Paging {
    pages: i64,
}

pub struct Sync<'a> {
    pub state: &'a AppState,
    pub scope: Scope,
    pub client: Client,
    pub cursor: Cursor,
    pub run_id: i64,
}

impl Sync<'_> {
    pub async fn run(&mut self) -> Result<()> {
        self.customers().await.context("clientes")?;
        self.orders().await.context("pedidos")
    }

    async fn customers(&mut self) -> Result<()> {
        let started = Utc::now();
        let filter = self.cursor.customers_since.map(|since| {
            let range = format!("between {} AND {}", iso(since), iso(started + Duration::days(1)));
            format!("(createdIn {range}) OR (updatedIn {range})")
        });
        let mut query = vec![("_fields", CUSTOMER_FIELDS), ("_size", "1000")];
        if let Some(f) = &filter { query.push(("_where", f)) }

        let mut token: Option<String> = None;
        loop {
            let response = match &token {
                None => self.client.get("/api/dataentities/CL/scroll", &query).await?,
                Some(t) => self.client.get("/api/dataentities/CL/scroll", &[("_token", t)]).await?,
            };
            if let Some(t) = response.headers().get("x-vtex-md-token") {
                token = Some(t.to_str()?.to_owned());
            }
            let page: Vec<Value> = response.json().await?;
            if page.is_empty() { break }
            for chunk in page.chunks(100) {
                let mut tx = db::tenant_tx(&self.state.pool, self.scope.tenant).await?;
                for c in chunk { ingest_customer(&mut tx, self.scope, c).await? }
                sqlx::query("UPDATE sync_runs SET customers = customers + $3 WHERE tenant_id = $1 AND id = $2")
                    .bind(self.scope.tenant).bind(self.run_id).bind(chunk.len() as i64)
                    .execute(&mut *tx).await?;
                tx.commit().await?;
            }
            if token.is_none() { bail!("a VTEX não devolveu o token de paginação") }
        }
        // Só avança no fim: se cair no meio, a próxima vez recomeça a leitura (regravar é inofensivo).
        self.cursor.customers_since = Some(started - Duration::hours(1));
        self.save_cursor().await
    }

    async fn orders(&mut self) -> Result<()> {
        let end = Utc::now();
        let start = self.cursor.start_date.unwrap_or(end - Duration::days(730));
        // Carga inicial interrompida retoma de onde parou; depois disso, relê a janela recente.
        let mut from = match self.cursor.orders_until {
            Some(until) => until.min(end - Duration::days(REREAD_DAYS)).max(start),
            None => start,
        };
        let mut span = Duration::days(7);
        while from < end {
            let to = (from + span).min(end);
            let first = self.client.list_orders(from, to, 1).await?;
            if first.paging.pages > MAX_PAGES {
                if span <= Duration::minutes(1) { bail!("pedidos demais em um minuto: {from}") }
                span = span / 2;
                continue;
            }
            let pages = first.paging.pages;
            self.ingest_orders(first.list).await?;
            for page in 2..=pages {
                let next = self.client.list_orders(from, to, page).await?;
                self.ingest_orders(next.list).await?;
            }
            if self.cursor.orders_until.is_none_or(|u| u < to) {
                self.cursor.orders_until = Some(to);
                self.save_cursor().await?;
            }
            from = to;
            span = (span + span).min(Duration::days(7));
        }
        Ok(())
    }

    /// Busca o detalhe só dos pedidos novos ou alterados.
    async fn ingest_orders(&self, summaries: Vec<Value>) -> Result<()> {
        let mut changed = Vec::new();
        let mut tx = db::tenant_tx(&self.state.pool, self.scope.tenant).await?;
        for s in summaries {
            let id = s["orderId"].as_str().context("pedido sem orderId")?.to_owned();
            if !ingest::has_raw(&mut tx, self.scope, "order_summary", &id, &s).await? {
                changed.push((id, s));
            }
        }
        tx.commit().await?;

        let client = &self.client;
        let mut details = futures::stream::iter(changed.into_iter().map(|(id, summary)| async move {
            let order: Value = client.get(&format!("/api/oms/pvt/orders/{id}"), &[]).await?.json().await?;
            Ok::<_, anyhow::Error>((id, summary, order))
        })).buffer_unordered(DETAIL_CONCURRENCY);

        while let Some((id, summary, order)) = details.try_next().await? {
            let mut tx = db::tenant_tx(&self.state.pool, self.scope.tenant).await?;
            ingest_order(&mut tx, self.scope, &id, &order).await.with_context(|| format!("pedido {id}"))?;
            // O resumo marca o pedido como processado, na mesma transação do detalhe.
            ingest::save_raw(&mut tx, self.scope, "order_summary", &id, &summary).await?;
            sqlx::query("UPDATE sync_runs SET orders = orders + 1 WHERE tenant_id = $1 AND id = $2")
                .bind(self.scope.tenant).bind(self.run_id).execute(&mut *tx).await?;
            tx.commit().await?;
        }
        Ok(())
    }

    async fn save_cursor(&self) -> Result<()> {
        let mut tx = db::tenant_tx(&self.state.pool, self.scope.tenant).await?;
        sqlx::query("UPDATE sources SET sync_cursor = $3 WHERE tenant_id = $1 AND id = $2")
            .bind(self.scope.tenant).bind(self.scope.source).bind(serde_json::to_value(&self.cursor)?)
            .execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }
}

async fn ingest_customer(tx: &mut db::Tx, scope: Scope, c: &Value) -> Result<()> {
    let id = text(c, "id").context("cliente sem id")?;
    ingest::save_raw(tx, scope, "customer", id, c).await?;
    let at = date(c, "updatedIn").or_else(|| date(c, "createdIn")).unwrap_or_else(Utc::now);

    let mut fields = Vec::new();
    push_name(&mut fields, c);
    push_document(&mut fields, c);
    if let Some(v) = text(c, "email") { fields.push(("email", v.to_owned())) }
    if let Some(v) = text(c, "homePhone").or_else(|| text(c, "phone")) { fields.push(("phone", v.to_owned())) }

    // userId é o mesmo identificador que o pedido traz em userProfileId.
    let external_id = text(c, "userId").unwrap_or(id);
    let profile = ingest::upsert_profile(tx, scope, external_id, at, &fields).await?;
    if let Some(granted) = c["isNewsletterOptIn"].as_bool() {
        ingest::save_consent(tx, scope, profile, "email", granted, "vtex:newsletter", at).await?;
    }
    Ok(())
}

async fn ingest_order(tx: &mut db::Tx, scope: Scope, id: &str, order: &Value) -> Result<()> {
    ingest::save_raw(tx, scope, "order", id, order).await?;
    let created = date(order, "creationDate").ok_or_else(|| anyhow!("sem creationDate"))?;
    let c = &order["clientProfileData"];

    let mut fields = Vec::new();
    push_name(&mut fields, c);
    push_document(&mut fields, c);
    if let Some(v) = text(c, "email") { fields.push(("email", v.to_owned())) }
    if let Some(v) = text(c, "phone") { fields.push(("phone", v.to_owned())) }
    let external_id = match text(c, "userProfileId") {
        Some(v) => v.to_owned(),
        None => format!("order:{id}"),
    };
    let profile = ingest::upsert_profile(tx, scope, &external_id, created, &fields).await?;

    let status = text(order, "status").unwrap_or_default();
    let event = |kind: &'static str, at| Event {
        kind,
        dedup_key: format!("{kind}:vtex:{id}"),
        occurred_at: at,
        amount_cents: order["value"].as_i64(),
        properties: json!({ "order_id": id, "status": status }),
    };
    let mut events = vec![event("order_created", created)];
    if let Some(at) = date(order, "authorizedDate") { events.push(event("order_paid", at)) }
    if matches!(status, "canceled" | "cancelled") {
        events.push(event("order_canceled", date(order, "lastChange").unwrap_or(created)));
    }
    for e in &events { ingest::save_event(tx, scope, profile, e).await? }
    Ok(())
}

fn push_name(fields: &mut Vec<(&'static str, String)>, v: &Value) {
    let name = [text(v, "firstName"), text(v, "lastName")].into_iter().flatten().collect::<Vec<_>>().join(" ");
    if !name.is_empty() { fields.push(("name", name)) }
}

fn push_document(fields: &mut Vec<(&'static str, String)>, v: &Value) {
    // Sem tipo informado, a validação dos dígitos decide se é mesmo um CPF.
    let is_cpf = text(v, "documentType").is_none_or(|t| t.eq_ignore_ascii_case("cpf"));
    if let (true, Some(d)) = (is_cpf, text(v, "document")) { fields.push(("cpf", d.to_owned())) }
}

fn text<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v[key].as_str().map(str::trim).filter(|s| !s.is_empty())
}

fn date(v: &Value, key: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(text(v, key)?).ok().map(|d| d.to_utc())
}

fn iso(d: DateTime<Utc>) -> String {
    d.to_rfc3339_opts(SecondsFormat::Millis, true)
}
