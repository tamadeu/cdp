//! Gravação comum a todos os conectores: bruto, cadastro, evento e consentimento.
use crate::{crypto::sha256_hex, db::Tx};
use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::Result;
use uuid::Uuid;

#[derive(Clone, Copy)]
pub struct Scope {
    pub tenant: Uuid,
    pub source: Uuid,
}

pub struct Event {
    pub kind: &'static str,
    /// Precisa ser igual em todas as fontes que trazem o mesmo fato.
    pub dedup_key: String,
    pub occurred_at: DateTime<Utc>,
    pub amount_cents: Option<i64>,
    pub properties: Value,
}

pub fn payload_hash(payload: &Value) -> String {
    sha256_hex(payload.to_string().as_bytes())
}

pub async fn has_raw(tx: &mut Tx, s: Scope, entity: &str, external_id: &str, payload: &Value) -> Result<bool> {
    sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM raw_records WHERE tenant_id = $1 AND source_id = $2
           AND entity = $3 AND external_id = $4 AND payload_hash = $5)")
        .bind(s.tenant).bind(s.source).bind(entity).bind(external_id).bind(payload_hash(payload))
        .fetch_one(&mut **tx).await
}

pub async fn save_raw(tx: &mut Tx, s: Scope, entity: &str, external_id: &str, payload: &Value) -> Result<()> {
    sqlx::query(
        "INSERT INTO raw_records (tenant_id, source_id, entity, external_id, payload, payload_hash)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING")
        .bind(s.tenant).bind(s.source).bind(entity).bind(external_id).bind(payload).bind(payload_hash(payload))
        .execute(&mut **tx).await?;
    Ok(())
}

/// Grava os campos (valores inválidos são descartados), liga a um cliente e devolve o cadastro.
/// Um dado mais antigo nunca sobrescreve um mais novo.
pub async fn upsert_profile(
    tx: &mut Tx, s: Scope, external_id: &str, observed_at: DateTime<Utc>, fields: &[(&str, String)],
) -> Result<Uuid> {
    let profile: Uuid = sqlx::query_scalar(
        "INSERT INTO source_profiles (tenant_id, source_id, external_id) VALUES ($1, $2, $3)
         ON CONFLICT (tenant_id, source_id, external_id) DO UPDATE SET external_id = excluded.external_id
         RETURNING id")
        .bind(s.tenant).bind(s.source).bind(external_id).fetch_one(&mut **tx).await?;

    let names: Vec<&str> = fields.iter().map(|f| f.0).collect();
    let values: Vec<&str> = fields.iter().map(|f| f.1.as_str()).collect();
    sqlx::query(
        "INSERT INTO profile_fields (tenant_id, profile_id, field, value, observed_at)
         SELECT $1, $2, f, v, $5 FROM (
           SELECT f, CASE f WHEN 'cpf'   THEN normalize_cpf(v)
                            WHEN 'email' THEN normalize_email(v)
                            WHEN 'phone' THEN normalize_phone(v)
                            ELSE nullif(btrim(v), '') END AS v
             FROM unnest($3::text[], $4::text[]) AS x(f, v)) n
          WHERE v IS NOT NULL
         ON CONFLICT (tenant_id, profile_id, field) DO UPDATE
           SET value = excluded.value, observed_at = excluded.observed_at
         WHERE excluded.observed_at >= profile_fields.observed_at")
        .bind(s.tenant).bind(profile).bind(names).bind(values).bind(observed_at)
        .execute(&mut **tx).await?;

    sqlx::query("SELECT resolve_profile($1)").bind(profile).execute(&mut **tx).await?;
    Ok(profile)
}

pub async fn save_event(tx: &mut Tx, s: Scope, profile: Uuid, e: &Event) -> Result<()> {
    sqlx::query(
        "INSERT INTO events (tenant_id, profile_id, type, dedup_key, occurred_at, amount_cents, properties)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, dedup_key) DO UPDATE
           SET amount_cents = excluded.amount_cents, properties = excluded.properties")
        .bind(s.tenant).bind(profile).bind(e.kind).bind(&e.dedup_key).bind(e.occurred_at)
        .bind(e.amount_cents).bind(&e.properties)
        .execute(&mut **tx).await?;
    Ok(())
}

/// Registra só mudanças. "Não aceitou" sem aceite anterior é ausência de resposta,
/// não descadastro, e por isso não derruba o aceite dado em outra fonte.
pub async fn save_consent(
    tx: &mut Tx, s: Scope, profile: Uuid, channel: &str, granted: bool, origin: &str, at: DateTime<Utc>,
) -> Result<()> {
    sqlx::query(
        "INSERT INTO consents (tenant_id, profile_id, channel, granted, origin, occurred_at)
         SELECT $1, $2, $3, $4, $5, $6
          WHERE $4 <> coalesce((SELECT granted FROM consents
                  WHERE tenant_id = $1 AND profile_id = $2 AND channel = $3
                  ORDER BY occurred_at DESC, id DESC LIMIT 1), false)")
        .bind(s.tenant).bind(profile).bind(channel).bind(granted).bind(origin).bind(at)
        .execute(&mut **tx).await?;
    Ok(())
}
