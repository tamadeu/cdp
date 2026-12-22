//! Fila de sincronização no próprio Postgres; várias instâncias podem rodar juntas.
use crate::{AppState, db, ingest::Scope, vtex};
use anyhow::{Context, Result, bail};
use serde_json::Value;
use std::time::Duration;
use uuid::Uuid;

pub async fn run(state: AppState) {
    loop {
        match run_next(&state).await {
            Ok(true) => continue,
            Ok(false) => {}
            Err(e) => tracing::error!("worker: {e:#}"),
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
    }
}

/// Executa uma sincronização pendente. Devolve false se não havia nenhuma.
pub async fn run_next(state: &AppState) -> Result<bool> {
    let claimed: Option<(Uuid, Uuid)> = sqlx::query_as(
        "UPDATE sync_queue q SET locked_until = now() + interval '5 minutes'
           FROM (SELECT tenant_id, source_id FROM sync_queue
                  WHERE run_after <= now() AND (locked_until IS NULL OR locked_until < now())
                  ORDER BY run_after LIMIT 1 FOR UPDATE SKIP LOCKED) n
          WHERE q.tenant_id = n.tenant_id AND q.source_id = n.source_id
        RETURNING q.tenant_id, q.source_id")
        .fetch_optional(&state.pool).await?;
    let Some((tenant, source)) = claimed else { return Ok(false) };
    let scope = Scope { tenant, source };

    let run_id = start_run(state, scope).await?;
    let result = tokio::select! {
        r = sync(state, scope, run_id) => r,
        e = keep_lock(state, scope) => Err(e),
    };
    if let Err(e) = &result { tracing::warn!(%tenant, %source, "sincronização falhou: {e:#}") }
    finish_run(state, scope, run_id, result).await?;
    Ok(true)
}

async fn start_run(state: &AppState, s: Scope) -> Result<i64> {
    let mut tx = db::tenant_tx(&state.pool, s.tenant).await?;
    sqlx::query(
        "UPDATE sync_runs SET status = 'failed', error = 'interrompida', finished_at = now()
          WHERE tenant_id = $1 AND source_id = $2 AND status = 'running'")
        .bind(s.tenant).bind(s.source).execute(&mut *tx).await?;
    let id = sqlx::query_scalar("INSERT INTO sync_runs (tenant_id, source_id) VALUES ($1, $2) RETURNING id")
        .bind(s.tenant).bind(s.source).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(id)
}

async fn sync(state: &AppState, scope: Scope, run_id: i64) -> Result<()> {
    let mut tx = db::tenant_tx(&state.pool, scope.tenant).await?;
    let (kind, sealed, cursor): (String, Option<Vec<u8>>, Value) = sqlx::query_as(
        "SELECT kind, credentials_enc, sync_cursor FROM sources WHERE tenant_id = $1 AND id = $2")
        .bind(scope.tenant).bind(scope.source).fetch_one(&mut *tx).await?;
    tx.commit().await?;

    let plain = state.crypto.decrypt(scope.tenant, scope.source, &sealed.context("fonte sem credencial")?)?;
    match kind.as_str() {
        "vtex" => {
            let client = vtex::Client::new(serde_json::from_slice(&plain)?, state.vtex_base_url.as_deref())?;
            vtex::Sync { state, scope, client, cursor: serde_json::from_value(cursor)?, run_id }.run().await
        }
        other => bail!("conector {other} ainda não existe"),
    }
}

/// Renova a reserva enquanto a sincronização roda; só retorna se falhar.
async fn keep_lock(state: &AppState, s: Scope) -> anyhow::Error {
    loop {
        tokio::time::sleep(Duration::from_secs(60)).await;
        let renewed = sqlx::query(
            "UPDATE sync_queue SET locked_until = now() + interval '5 minutes'
              WHERE tenant_id = $1 AND source_id = $2")
            .bind(s.tenant).bind(s.source).execute(&state.pool).await;
        if let Err(e) = renewed { return e.into() }
    }
}

async fn finish_run(state: &AppState, s: Scope, run_id: i64, result: Result<()>) -> Result<()> {
    let error = result.err().map(|e| format!("{e:#}"));
    let mut tx = db::tenant_tx(&state.pool, s.tenant).await?;
    sqlx::query(
        "UPDATE sync_runs SET status = CASE WHEN $3::text IS NULL THEN 'succeeded' ELSE 'failed' END,
                error = $3, finished_at = now() WHERE tenant_id = $1 AND id = $2")
        .bind(s.tenant).bind(run_id).bind(&error).execute(&mut *tx).await?;
    // Sucesso: de novo em 6 horas. Falha: 5, 10, 20... minutos, até 6 horas.
    sqlx::query(
        "UPDATE sync_queue SET locked_until = NULL,
                failures = CASE WHEN $3 THEN failures + 1 ELSE 0 END,
                run_after = now() + CASE WHEN $3
                  THEN least(interval '5 minutes' * power(2, least(failures, 10)), interval '6 hours')
                  ELSE interval '6 hours' END
          WHERE tenant_id = $1 AND source_id = $2")
        .bind(s.tenant).bind(s.source).bind(error.is_some()).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}
