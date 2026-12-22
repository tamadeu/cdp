pub mod api;
pub mod crypto;
pub mod db;
pub mod error;
pub mod ingest;
pub mod vtex;
pub mod worker;

#[derive(Clone)]
pub struct AppState {
    pub pool: sqlx::PgPool,
    pub crypto: crypto::Crypto,
    /// Substitui o endereço da VTEX nos testes.
    pub vtex_base_url: Option<String>,
}
