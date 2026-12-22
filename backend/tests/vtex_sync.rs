//! Fluxo completo contra um Postgres real e uma VTEX simulada.
//! Precisa de TEST_DATABASE_ADMIN_URL e TEST_DATABASE_URL (ver README).
use axum::{Json, Router, extract::{Path, Query, State}, http::StatusCode, response::IntoResponse, routing::get};
use base64::{Engine, engine::general_purpose::STANDARD};
use cdp::{AppState, api, crypto::Crypto, db, ingest::{self, Scope}, worker};
use chrono::{DateTime, Duration, Utc};
use serde_json::{Value, json};
use std::{collections::HashMap, sync::{Arc, Mutex}};
use uuid::Uuid;

#[derive(Default)]
struct Fake {
    orders: Vec<Value>,
    details: usize,
    failures_left: usize,
}
type Shared = Arc<Mutex<Fake>>;

fn order(id: &str, days_ago: i64, user: &str, cpf: &str, status: &str) -> Value {
    let at = Utc::now() - Duration::days(days_ago);
    json!({ "orderId": id, "creationDate": at.to_rfc3339(), "authorizedDate": at.to_rfc3339(),
            "status": status, "value": 15990,
            "clientProfileData": { "userProfileId": user, "firstName": "Maria", "lastName": "S.",
              "document": cpf, "documentType": "cpf", "email": "x1y2@ct.vtex.com.br", "phone": "+5511987654321" } })
}

async fn orders(State(f): State<Shared>, Query(q): Query<HashMap<String, String>>) -> impl IntoResponse {
    let mut f = f.lock().unwrap();
    if f.failures_left > 0 {
        f.failures_left -= 1;
        return (StatusCode::TOO_MANY_REQUESTS, [("retry-after", "0")], Json(json!({}))).into_response();
    }
    let filter = q["f_creationDate"].trim_start_matches("creationDate:[").trim_end_matches(']');
    let (a, b) = filter.split_once(" TO ").unwrap();
    let (a, b): (DateTime<Utc>, DateTime<Utc>) = (a.parse().unwrap(), b.parse().unwrap());
    let list: Vec<Value> = f.orders.iter()
        .filter(|o| (a..=b).contains(&o["creationDate"].as_str().unwrap().parse::<DateTime<Utc>>().unwrap()))
        .map(|o| json!({ "orderId": o["orderId"], "status": o["status"] })).collect();
    // Janela de 7 dias "cheia demais" no pedido o1: obriga o conector a dividir o período.
    let crowded = b - a > Duration::days(4) && list.iter().any(|o| o["orderId"] == "o1");
    Json(json!({ "list": list, "paging": { "pages": if crowded { 31 } else { 1 } } })).into_response()
}

async fn detail(State(f): State<Shared>, Path(id): Path<String>) -> Json<Value> {
    let mut f = f.lock().unwrap();
    f.details += 1;
    Json(f.orders.iter().find(|o| o["orderId"] == id.as_str()).unwrap().clone())
}

async fn scroll(Query(q): Query<HashMap<String, String>>) -> impl IntoResponse {
    let page = if q.contains_key("_token") || q.contains_key("_where") { json!([]) } else {
        json!([{ "id": "doc1", "userId": "u1", "firstName": "Maria", "lastName": "S.", "email": " Maria@Novo.com",
                 "document": "529.982.247-25", "documentType": "cpf", "homePhone": "(11) 98765-4321",
                 "isNewsletterOptIn": true, "createdIn": "2024-01-01T00:00:00Z", "updatedIn": Utc::now().to_rfc3339() },
               { "id": "doc2", "userId": "u2", "firstName": "Joao", "email": "maria@novo.com",
                 "document": "11144477735", "documentType": "cpf", "isNewsletterOptIn": false,
                 "createdIn": "2024-01-02T00:00:00Z", "updatedIn": null }])
    };
    ([("X-VTEX-MD-TOKEN", "tok")], Json(page))
}

async fn spawn(app: Router) -> String {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", l.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(l, app).await.unwrap() });
    url
}

struct Api(reqwest::Client, String, String);
impl Api {
    async fn get(&self, path: &str) -> (u16, Value) {
        let r = self.0.get(format!("{}{path}", self.1)).bearer_auth(&self.2).send().await.unwrap();
        (r.status().as_u16(), r.json().await.unwrap())
    }
    async fn post(&self, path: &str, body: Value) -> u16 {
        self.0.post(format!("{}{path}", self.1)).bearer_auth(&self.2).json(&body).send().await.unwrap().status().as_u16()
    }
}

#[tokio::test]
async fn full_flow() {
    let admin = db::connect(&std::env::var("TEST_DATABASE_ADMIN_URL").expect("TEST_DATABASE_ADMIN_URL")).await.unwrap();
    db::MIGRATOR.run(&admin).await.unwrap();
    assert!(db::ensure_rls_applies(&admin).await.is_err());
    let pool = db::connect(&std::env::var("TEST_DATABASE_URL").expect("TEST_DATABASE_URL")).await.unwrap();
    db::ensure_rls_applies(&pool).await.unwrap();

    let fake: Shared = Arc::new(Mutex::new(Fake {
        orders: vec![order("o1", 60, "u1", "52998224725", "invoiced"),
                     order("o2", 5, "u1", "52998224725", "payment-approved")],
        failures_left: 0, details: 0,
    }));
    let vtex = spawn(Router::new()
        .route("/api/oms/pvt/orders", get(orders)).route("/api/oms/pvt/orders/{id}", get(detail))
        .route("/api/dataentities/CL/search", get(|| async { Json(json!([])) }))
        .route("/api/dataentities/CL/scroll", get(scroll)).with_state(fake.clone())).await;

    let state = AppState { pool: pool.clone(), crypto: Crypto::from_base64(&STANDARD.encode([1u8; 32])).unwrap(),
                           vtex_base_url: Some(vtex) };
    let (a, key_a) = db::create_tenant(&admin, "A").await.unwrap();
    let (_, key_b) = db::create_tenant(&admin, "B").await.unwrap();
    let url = spawn(api::router(state.clone())).await;
    let api_a = Api(reqwest::Client::new(), url.clone(), key_a);
    let api_b = Api(reqwest::Client::new(), url.clone(), key_b);
    assert_eq!(Api(reqwest::Client::new(), url, "errada".into()).get("/v1/me").await.0, 401);

    // Conta com caracteres de endereço é recusada (evita apontar para outro servidor).
    let source = |account: &str| json!({ "name": "Loja", "account": account, "app_key": "k", "app_token": "t" });
    assert_eq!(api_a.post("/v1/sources", source("evil.com/x")).await, 400);
    assert_eq!(api_a.post("/v1/sources", source("loja")).await, 201);

    // Carga inicial, com a VTEX pedindo para esperar no começo.
    fake.lock().unwrap().failures_left = 2;
    assert!(worker::run_next(&state).await.unwrap());
    let (_, sources) = api_a.get("/v1/sources").await;
    let run = &sources[0]["last_run"];
    assert_eq!((&run["status"], &run["customers"], &run["orders"]), (&json!("succeeded"), &json!(2), &json!(2)), "{run}");
    assert!(!sources.to_string().contains("app_"), "a credencial não pode sair na API");
    assert!(!worker::run_next(&state).await.unwrap(), "nada pendente depois do sucesso");

    // Maria e João dividem o e-mail, mas têm CPF diferente: dois clientes e uma revisão.
    let (_, list) = api_a.get("/v1/customers").await;
    assert_eq!(list["items"].as_array().unwrap().len(), 2);
    let (_, found) = api_a.get("/v1/customers?q=529.982.247-25").await;
    let id = found["items"][0]["id"].as_str().unwrap().to_owned();
    let (_, maria) = api_a.get(&format!("/v1/customers/{id}")).await;
    let field = |n: &str| maria["fields"].as_array().unwrap().iter().find(|f| f["field"] == n).unwrap()["value"].clone();
    assert_eq!(field("email"), "maria@novo.com");
    assert_eq!(field("phone"), "+5511987654321");
    assert_eq!((&maria["totals"]["orders"], &maria["totals"]["amount_cents"]), (&json!(2), &json!(31980)));
    assert_eq!(maria["consents"][0]["granted"], true);
    let (_, reviews) = api_a.get("/v1/reviews").await;
    assert_eq!(reviews.as_array().unwrap().len(), 1);

    // Visão geral e filtros.
    let (_, o) = api_a.get("/v1/overview").await;
    assert_eq!((&o["customers"], &o["email_consent"], &o["completeness"]["phone"]), (&json!(2), &json!(1), &json!(1)));
    assert_eq!(o["last_30_days"], json!({ "orders": 1, "amount_cents": 15990, "buyers": 1 }));
    assert_eq!(o["months"].as_array().unwrap().len(), 12);
    assert_eq!(o["months"].as_array().unwrap().iter().map(|m| m["orders"].as_i64().unwrap()).sum::<i64>(), 2);
    assert_eq!(api_a.get("/v1/customers?email_consent=true&source=vtex").await.1["total"], 1);
    assert_eq!(api_a.get("/v1/customers?source=guru").await.1["total"], 0);
    assert_eq!(api_b.get("/v1/overview").await.1["customers"], 0);

    // Outra empresa não enxerga nem altera nada.
    assert_eq!(api_b.get("/v1/customers").await.1["items"], json!([]));
    assert_eq!(api_b.get(&format!("/v1/customers/{id}")).await.0, 404);
    let source_id: Uuid = sources[0]["id"].as_str().unwrap().parse().unwrap();
    assert_eq!(api_b.post(&format!("/v1/sources/{source_id}/sync"), json!({})).await, 404);
    let review = format!("/v1/reviews/{}", reviews[0]["id"]);
    assert_eq!(api_b.post(&review, json!({ "merge": true })).await, 404);

    // Segunda rodada: só o pedido que mudou é buscado de novo, e o cancelado sai do total.
    fake.lock().unwrap().details = 0;
    fake.lock().unwrap().orders[1] = order("o2", 5, "u1", "52998224725", "canceled");
    assert_eq!(api_a.post(&format!("/v1/sources/{source_id}/sync"), json!({})).await, 202);
    assert!(worker::run_next(&state).await.unwrap());
    assert_eq!(fake.lock().unwrap().details, 1);
    let (_, maria) = api_a.get(&format!("/v1/customers/{id}")).await;
    assert_eq!((&maria["totals"]["orders"], &maria["totals"]["amount_cents"]), (&json!(1), &json!(15990)));

    // Cadastro antigo não sobrescreve o novo.
    let scope = Scope { tenant: a, source: source_id };
    let mut tx = db::tenant_tx(&pool, a).await.unwrap();
    ingest::upsert_profile(&mut tx, scope, "u1", Utc::now() - Duration::days(900),
        &[("email", "antigo@x.com".into()), ("cpf", "123".into())]).await.unwrap();
    tx.commit().await.unwrap();
    let (_, old) = api_a.get("/v1/customers?q=antigo@x.com").await;
    assert_eq!(old["items"], json!([]));

    // União manual junta os dois clientes e encerra a revisão.
    assert_eq!(api_a.post(&review, json!({ "merge": true })).await, 204);
    assert_eq!(api_a.get("/v1/reviews").await.1, json!([]));
    let (_, list) = api_a.get("/v1/customers").await;
    assert_eq!(list["items"].as_array().unwrap().len(), 1);
}
