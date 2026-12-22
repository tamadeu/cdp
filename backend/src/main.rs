use anyhow::{Context, Result, bail};
use cdp::{AppState, api, crypto::Crypto, db, worker};
use std::env::var;

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(var("RUST_LOG").unwrap_or_else(|_| "info,sqlx=warn".into())).init();

    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["migrate"] => {
            db::MIGRATOR.run(&db::connect(&env("DATABASE_ADMIN_URL")?).await?).await?;
            println!("Banco atualizado.");
        }
        ["create-tenant", name] => {
            let (id, key) = db::create_tenant(&db::connect(&env("DATABASE_ADMIN_URL")?).await?, name).await?;
            println!("Empresa: {id}\nChave de acesso (guarde, não será mostrada de novo): {key}");
        }
        ["serve"] => serve().await?,
        _ => bail!("uso: cdp migrate | create-tenant <nome> | serve"),
    }
    Ok(())
}

async fn serve() -> Result<()> {
    let pool = db::connect(&env("DATABASE_URL")?).await?;
    db::ensure_rls_applies(&pool).await?;
    let state = AppState { pool, crypto: Crypto::from_base64(&env("CDP_MASTER_KEY")?)?, vtex_base_url: var("VTEX_BASE_URL").ok() };
    let addr = var("LISTEN_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into());
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!("API em http://{addr}");
    tokio::spawn(worker::run(state.clone()));
    axum::serve(listener, api::router(state)).await?;
    Ok(())
}

fn env(name: &str) -> Result<String> {
    var(name).with_context(|| format!("defina {name}"))
}
