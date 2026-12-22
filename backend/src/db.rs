use anyhow::{Result, ensure};
use sqlx::{PgPool, Postgres, Transaction, postgres::{PgConnectOptions, PgPoolOptions}};
use uuid::Uuid;

pub type Tx = Transaction<'static, Postgres>;

pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!();

pub async fn connect(url: &str) -> Result<PgPool> {
    let options: PgConnectOptions = url.parse()?;
    let options = options.options([("search_path", "cdp,public")]);
    Ok(PgPoolOptions::new().max_connections(10).connect_with(options).await?)
}

/// Impede subir a API com um usuário que ignora o isolamento entre empresas.
pub async fn ensure_rls_applies(pool: &PgPool) -> Result<()> {
    let bypass: bool = sqlx::query_scalar(
        "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user")
        .fetch_one(pool).await?;
    ensure!(!bypass, "DATABASE_URL usa um usuário que ignora o RLS; use um membro de cdp_app");
    Ok(())
}

/// Toda consulta a dados de uma empresa passa por aqui.
pub async fn tenant_tx(pool: &PgPool, tenant: Uuid) -> Result<Tx, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT set_config('app.tenant_id', $1, true)")
        .bind(tenant.to_string()).execute(&mut *tx).await?;
    Ok(tx)
}

pub async fn create_tenant(admin: &PgPool, name: &str) -> Result<(Uuid, String)> {
    let (id, key) = (Uuid::new_v4(), crate::crypto::new_api_key());
    let mut tx = tenant_tx(admin, id).await?;
    sqlx::query("INSERT INTO tenants (id, name) VALUES ($1, $2)")
        .bind(id).bind(name).execute(&mut *tx).await?;
    sqlx::query("INSERT INTO api_keys (key_hash, tenant_id) VALUES ($1, $2)")
        .bind(crate::crypto::sha256_hex(key.as_bytes())).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok((id, key))
}
