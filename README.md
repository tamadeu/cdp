# CDP

Plataforma de dados de clientes (SaaS): junta os cadastros de várias fontes num perfil único por cliente.

- `backend/`: Rust (axum, sqlx). API e sincronização no mesmo programa.
- `frontend/`: Next.js com shadcn/ui.
- Banco: PostgreSQL 15+, com isolamento entre empresas por RLS.

## Rodar

```sh
docker compose up -d

cd backend
cp .env.example .env              # preencha CDP_MASTER_KEY: openssl rand -base64 32
cargo run -- migrate
cargo run -- create-tenant "Minha empresa"   # mostra a chave de acesso uma única vez
cargo run -- serve

cd ../frontend                    # em outro terminal
cp .env.example .env.local
npm install && npm run dev        # http://localhost:3000, entre com a chave
```

Guarde a `CDP_MASTER_KEY`: sem ela, as credenciais das fontes não podem ser recuperadas.

Depois de atualizar o código, rode `cargo run -- migrate` e `npm install` de novo.

## Testar

```sh
docker compose exec db createdb -U cdp_admin cdp_test
cd backend
export TEST_DATABASE_ADMIN_URL=postgres://cdp_admin:cdp_admin@localhost:5432/cdp_test
export TEST_DATABASE_URL=postgres://cdp_api:cdp_api@localhost:5432/cdp_test
cargo test
```

## Como funciona

1. O conector lê a fonte e guarda a resposta original em `raw_records`.
2. Os campos são normalizados em `profile_fields`. CPF inválido e e-mail mascarado da VTEX são descartados.
3. `resolve_profile()` une por CPF e, na falta dele, por e-mail. Casos ambíguos vão para `match_reviews`.
4. `customer_fields` escolhe o valor de cada campo pelas regras de prioridade.

A VTEX sincroniza a cada 6 horas. Os pedidos dos últimos 30 dias são relidos para captar mudanças de status,
e só os alterados têm o detalhe buscado de novo.

## Ainda não existe

- Conectores Guru, SAP e CSV
- Segmentos e envio para outras ferramentas (as tabelas de segmentos já existem)
- União por telefone
- Exclusão de dados a pedido do titular (LGPD), incluindo `raw_records`
- Usuários individuais: hoje o acesso é por uma chave da empresa
