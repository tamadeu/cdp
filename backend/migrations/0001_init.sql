-- Esquema inicial da CDP (PostgreSQL 15+). O papel cdp_app e criado antes (docker/init.sql).
CREATE SCHEMA cdp;
SET LOCAL search_path = cdp, public;

CREATE FUNCTION current_tenant() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

------------------------------------------------------------------
-- 1. Tenants e fontes
------------------------------------------------------------------
CREATE TABLE tenants (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sources (
  tenant_id       uuid NOT NULL REFERENCES tenants(id),
  id              uuid NOT NULL DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN ('vtex','guru','sap_b1','csv')),
  name            text NOT NULL,
  credentials_enc bytea,                       -- cifrado na aplicacao; a chave fica fora do banco
  sync_cursor     jsonb NOT NULL DEFAULT '{}', -- ponto de retomada da sincronizacao
  enabled         boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, id)
);

------------------------------------------------------------------
-- 2. Dados brutos: permitem reprocessar sem chamar a API de novo
------------------------------------------------------------------
CREATE TABLE raw_records (
  tenant_id    uuid NOT NULL,
  id           bigint GENERATED ALWAYS AS IDENTITY,
  source_id    uuid NOT NULL,
  entity       text NOT NULL,                  -- customer, order, subscription...
  external_id  text NOT NULL,
  payload      jsonb NOT NULL,
  payload_hash text NOT NULL,                  -- evita gravar a mesma versao duas vezes
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, source_id, entity, external_id, payload_hash),
  FOREIGN KEY (tenant_id, source_id) REFERENCES sources (tenant_id, id)
);

------------------------------------------------------------------
-- 3. Cadastros por fonte, campo a campo
------------------------------------------------------------------
CREATE TABLE source_profiles (
  tenant_id   uuid NOT NULL,
  id          uuid NOT NULL DEFAULT gen_random_uuid(),
  source_id   uuid NOT NULL,
  external_id text NOT NULL,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, source_id, external_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES sources (tenant_id, id)
);

CREATE TABLE profile_fields (
  tenant_id   uuid NOT NULL,
  profile_id  uuid NOT NULL,
  field       text NOT NULL,                   -- cpf, email, phone, name, club_status...
  value       text NOT NULL,                   -- ja normalizado
  observed_at timestamptz NOT NULL,            -- data do dado na origem, nao da carga
  PRIMARY KEY (tenant_id, profile_id, field),
  FOREIGN KEY (tenant_id, profile_id) REFERENCES source_profiles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON profile_fields (tenant_id, field, value) WHERE field IN ('cpf','email','phone');

------------------------------------------------------------------
-- 4. Identidade
------------------------------------------------------------------
CREATE TABLE customers (
  tenant_id  uuid NOT NULL REFERENCES tenants(id),
  id         uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

-- O historico fica: desfazer uma uniao = encerrar o vinculo e criar outro.
CREATE TABLE identity_links (
  tenant_id   uuid NOT NULL,
  id          bigint GENERATED ALWAYS AS IDENTITY,
  profile_id  uuid NOT NULL,
  customer_id uuid NOT NULL,
  rule        text NOT NULL CHECK (rule IN ('new','cpf','email','manual')),
  linked_at   timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, profile_id)  REFERENCES source_profiles (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_active_link ON identity_links (tenant_id, profile_id) WHERE ended_at IS NULL;
CREATE INDEX ON identity_links (tenant_id, customer_id) WHERE ended_at IS NULL;

-- Casos ambiguos vao para uma pessoa decidir.
CREATE TABLE match_reviews (
  tenant_id   uuid NOT NULL,
  id          bigint GENERATED ALWAYS AS IDENTITY,
  profile_id  uuid NOT NULL,
  customer_id uuid NOT NULL,                   -- candidato a uniao
  reason      text NOT NULL,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','merged','rejected')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, profile_id, customer_id),
  FOREIGN KEY (tenant_id, profile_id)  REFERENCES source_profiles (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id) ON DELETE CASCADE
);

------------------------------------------------------------------
-- 5. Regra de prioridade por campo, editavel na tela.
--    Fonte com menor priority vence; empate ou sem regra: o mais recente.
------------------------------------------------------------------
CREATE TABLE field_rules (
  tenant_id uuid NOT NULL,
  field     text NOT NULL,
  source_id uuid NOT NULL,
  priority  int  NOT NULL,
  PRIMARY KEY (tenant_id, field, source_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES sources (tenant_id, id)
);

------------------------------------------------------------------
-- 6. Eventos, consentimento, segmentos
------------------------------------------------------------------
-- Ligado ao cadastro da fonte, nao ao cliente: ao desfazer uma uniao,
-- os eventos acompanham o cadastro automaticamente.
CREATE TABLE events (
  tenant_id    uuid NOT NULL,
  id           bigint GENERATED ALWAYS AS IDENTITY,
  profile_id   uuid NOT NULL,
  type         text NOT NULL,                  -- order_paid, subscription_canceled...
  dedup_key    text NOT NULL,                  -- ex.: order_paid:vtex:12345, igual se vier pelo SAP
  occurred_at  timestamptz NOT NULL,
  amount_cents bigint,
  properties   jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, dedup_key),
  FOREIGN KEY (tenant_id, profile_id) REFERENCES source_profiles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON events (tenant_id, profile_id, occurred_at DESC);
CREATE INDEX ON events (tenant_id, type, occurred_at DESC);

CREATE TABLE consents (
  tenant_id   uuid NOT NULL,
  id          bigint GENERATED ALWAYS AS IDENTITY,
  profile_id  uuid NOT NULL,
  channel     text NOT NULL CHECK (channel IN ('email','whatsapp','sms','ads')),
  granted     boolean NOT NULL,
  origin      text NOT NULL,                   -- onde foi coletado (prova)
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, profile_id) REFERENCES source_profiles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON consents (tenant_id, profile_id, channel, occurred_at DESC);

CREATE TABLE segments (
  tenant_id  uuid NOT NULL REFERENCES tenants(id),
  id         uuid NOT NULL DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  definition jsonb NOT NULL,                   -- regras em JSON, compiladas pela app; nunca SQL do usuario
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE segment_members (
  tenant_id   uuid NOT NULL,
  segment_id  uuid NOT NULL,
  customer_id uuid NOT NULL,
  entered_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, segment_id, customer_id),
  FOREIGN KEY (tenant_id, segment_id)  REFERENCES segments (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id) ON DELETE CASCADE
);

------------------------------------------------------------------
-- 7. Operacao: chaves de API, fila e historico de sincronizacao
------------------------------------------------------------------
-- Sem RLS: consultada antes de saber o tenant. A aplicacao so le por authenticate().
CREATE TABLE api_keys (
  key_hash   text PRIMARY KEY,                  -- SHA-256; a chave em si nunca e gravada
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE FUNCTION authenticate(p_hash text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = cdp, pg_temp AS
$$ SELECT tenant_id FROM api_keys WHERE key_hash = p_hash AND revoked_at IS NULL $$;

-- Sem RLS: o worker procura trabalho de todos os tenants. Guarda so ids e horarios.
CREATE TABLE sync_queue (
  tenant_id    uuid NOT NULL,
  source_id    uuid NOT NULL,
  run_after    timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  failures     int NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, source_id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES sources (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sync_queue (run_after);

CREATE TABLE sync_runs (
  tenant_id   uuid NOT NULL,
  id          bigint GENERATED ALWAYS AS IDENTITY,
  source_id   uuid NOT NULL,
  status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed')),
  customers   bigint NOT NULL DEFAULT 0,
  orders      bigint NOT NULL DEFAULT 0,
  error       text,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, source_id) REFERENCES sources (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON sync_runs (tenant_id, source_id, id DESC);

------------------------------------------------------------------
-- 8. Normalizacao (devolve NULL se invalido: nao gravar o campo)
------------------------------------------------------------------
CREATE FUNCTION normalize_cpf(p text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE d text := regexp_replace(coalesce(p, ''), '\D', '', 'g'); s int; r int;
BEGIN
  IF length(d) BETWEEN 9 AND 10 THEN d := lpad(d, 11, '0'); END IF; -- zeros perdidos em planilha
  IF length(d) <> 11 OR d = repeat(left(d, 1), 11) THEN RETURN NULL; END IF;
  FOR n IN 9..10 LOOP
    s := 0;
    FOR i IN 1..n LOOP s := s + substr(d, i, 1)::int * (n + 2 - i); END LOOP;
    r := (s * 10) % 11;
    IF r = 10 THEN r := 0; END IF;
    IF r <> substr(d, n + 1, 1)::int THEN RETURN NULL; END IF;
  END LOOP;
  RETURN d;
END $$;

-- Descarta o e-mail mascarado que a VTEX pode devolver nos pedidos.
CREATE FUNCTION normalize_email(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND e !~ '@ct\.vtex\.com\.br$' THEN e END
  FROM (SELECT lower(btrim(p)) AS e) x
$$;

-- Telefone brasileiro em E.164 (+55 DDD numero).
CREATE FUNCTION normalize_phone(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d ~ '^55[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$' THEN '+' || d
              WHEN d ~ '^[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$'   THEN '+55' || d END
  FROM (SELECT regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^0+', '') AS d) x
$$;

------------------------------------------------------------------
-- 9. Resolucao de identidade: chamar apos gravar os campos do cadastro
------------------------------------------------------------------
CREATE FUNCTION resolve_profile(p_profile uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = cdp, pg_temp AS $$
DECLARE
  t uuid := current_tenant();
  v_cpf text; v_email text; v_current uuid; v_target uuid; v_rule text := 'new';
  v_found uuid[];
BEGIN
  IF t IS NULL THEN RAISE EXCEPTION 'app.tenant_id nao definido'; END IF;
  -- Uma resolucao por vez em cada tenant, para nao criar clientes duplicados.
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text, 0));

  SELECT max(value) FILTER (WHERE field = 'cpf'), max(value) FILTER (WHERE field = 'email')
    INTO v_cpf, v_email
    FROM profile_fields WHERE tenant_id = t AND profile_id = p_profile;
  SELECT customer_id INTO v_current FROM identity_links
   WHERE tenant_id = t AND profile_id = p_profile AND ended_at IS NULL;

  -- 1) CPF
  IF v_cpf IS NOT NULL THEN
    SELECT array_agg(DISTINCT l.customer_id) INTO v_found
      FROM profile_fields f
      JOIN identity_links l ON l.tenant_id = f.tenant_id AND l.profile_id = f.profile_id AND l.ended_at IS NULL
     WHERE f.tenant_id = t AND f.field = 'cpf' AND f.value = v_cpf AND f.profile_id <> p_profile;
    IF cardinality(v_found) = 1 THEN v_target := v_found[1]; v_rule := 'cpf'; END IF;
  END IF;

  -- 2) E-mail, somente se o CPF nao encontrou ninguem
  IF v_found IS NULL AND v_email IS NOT NULL THEN
    SELECT array_agg(DISTINCT l.customer_id) INTO v_found
      FROM profile_fields f
      JOIN identity_links l ON l.tenant_id = f.tenant_id AND l.profile_id = f.profile_id AND l.ended_at IS NULL
     WHERE f.tenant_id = t AND f.field = 'email' AND f.value = v_email AND f.profile_id <> p_profile;
    -- E-mail igual com CPF diferente (casal, familia): nao une.
    IF cardinality(v_found) = 1 AND NOT EXISTS (
      SELECT 1 FROM identity_links l
        JOIN profile_fields f ON f.tenant_id = l.tenant_id AND f.profile_id = l.profile_id AND f.field = 'cpf'
       WHERE l.tenant_id = t AND l.customer_id = v_found[1] AND l.ended_at IS NULL
         AND l.profile_id <> p_profile AND v_cpf IS NOT NULL AND f.value <> v_cpf
    ) THEN v_target := v_found[1]; v_rule := 'email'; END IF;
  END IF;

  -- Cadastro ja vinculado nunca muda sozinho; novo sem par vira cliente.
  IF v_current IS NULL THEN
    IF v_target IS NULL THEN
      INSERT INTO customers (tenant_id) VALUES (t) RETURNING id INTO v_target;
    END IF;
    INSERT INTO identity_links (tenant_id, profile_id, customer_id, rule)
    VALUES (t, p_profile, v_target, v_rule);
    v_current := v_target;
  END IF;

  -- Qualquer outro candidato fica para revisao, uma vez por dupla de clientes.
  INSERT INTO match_reviews (tenant_id, profile_id, customer_id, reason)
  SELECT t, p_profile, c, 'identificador igual, uniao nao automatica'
    FROM unnest(v_found) c
   WHERE c <> v_current AND NOT EXISTS (
     SELECT 1 FROM match_reviews m
       JOIN identity_links l ON l.tenant_id = t AND l.profile_id = m.profile_id AND l.ended_at IS NULL
      WHERE m.tenant_id = t AND ((m.customer_id = c AND l.customer_id = v_current)
                              OR (m.customer_id = v_current AND l.customer_id = c)))
  ON CONFLICT DO NOTHING;

  RETURN v_current;
END $$;

------------------------------------------------------------------
-- 10. Revisao: unir ou rejeitar
------------------------------------------------------------------
CREATE FUNCTION decide_review(p_review bigint, p_merge boolean) RETURNS boolean
LANGUAGE plpgsql SET search_path = cdp, pg_temp AS $$
DECLARE t uuid := current_tenant(); v match_reviews; v_from uuid; v_moved uuid[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text, 0));
  SELECT * INTO v FROM match_reviews WHERE tenant_id = t AND id = p_review AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT p_merge THEN
    UPDATE match_reviews SET status = 'rejected' WHERE tenant_id = t AND id = p_review;
    RETURN true;
  END IF;

  SELECT customer_id INTO v_from FROM identity_links
   WHERE tenant_id = t AND profile_id = v.profile_id AND ended_at IS NULL;
  -- Todos os cadastros do cliente absorvido passam para o candidato.
  SELECT coalesce(array_agg(profile_id), '{}') INTO v_moved FROM identity_links
   WHERE tenant_id = t AND customer_id = v_from AND customer_id <> v.customer_id AND ended_at IS NULL;
  UPDATE identity_links SET ended_at = now()
   WHERE tenant_id = t AND profile_id = ANY (v_moved) AND ended_at IS NULL;
  INSERT INTO identity_links (tenant_id, profile_id, customer_id, rule)
  SELECT t, p, v.customer_id, 'manual' FROM unnest(v_moved) p;

  -- Revisoes que apontavam para o cliente absorvido passam a apontar para o que ficou.
  INSERT INTO match_reviews (tenant_id, profile_id, customer_id, reason)
  SELECT t, profile_id, v.customer_id, reason FROM match_reviews
   WHERE tenant_id = t AND customer_id = v_from AND status = 'open'
  ON CONFLICT DO NOTHING;
  UPDATE match_reviews SET status = 'merged'
   WHERE tenant_id = t AND status = 'open' AND v_from <> v.customer_id AND customer_id = v_from;
  -- O que ja ficou no mesmo cliente esta resolvido.
  UPDATE match_reviews m SET status = 'merged' FROM identity_links l
   WHERE m.tenant_id = t AND m.status = 'open' AND l.tenant_id = t AND l.ended_at IS NULL
     AND l.profile_id = m.profile_id AND l.customer_id = m.customer_id;
  RETURN true;
END $$;

------------------------------------------------------------------
-- 11. Perfil unico e consentimento efetivo
--    Comeca como view; materializar em tabela quando o volume pedir.
------------------------------------------------------------------
CREATE VIEW customer_fields WITH (security_invoker = true) AS
SELECT DISTINCT ON (l.tenant_id, l.customer_id, f.field)
       l.tenant_id, l.customer_id, f.field, f.value, s.kind AS source, f.observed_at
  FROM identity_links l
  JOIN profile_fields f  ON f.tenant_id = l.tenant_id AND f.profile_id = l.profile_id
  JOIN source_profiles p ON p.tenant_id = l.tenant_id AND p.id = l.profile_id
  JOIN sources s         ON s.tenant_id = p.tenant_id AND s.id = p.source_id
  LEFT JOIN field_rules r ON r.tenant_id = f.tenant_id AND r.field = f.field AND r.source_id = p.source_id
 WHERE l.ended_at IS NULL
 ORDER BY l.tenant_id, l.customer_id, f.field, r.priority NULLS LAST, f.observed_at DESC, f.profile_id;

-- Registro mais recente por canal entre todas as fontes; no empate, vale a recusa.
CREATE VIEW customer_consents WITH (security_invoker = true) AS
SELECT DISTINCT ON (l.tenant_id, l.customer_id, c.channel)
       l.tenant_id, l.customer_id, c.channel, c.granted, c.origin, c.occurred_at
  FROM identity_links l
  JOIN consents c ON c.tenant_id = l.tenant_id AND c.profile_id = l.profile_id
 WHERE l.ended_at IS NULL
 ORDER BY l.tenant_id, l.customer_id, c.channel, c.occurred_at DESC, c.granted;

------------------------------------------------------------------
-- 12. Isolamento entre tenants (RLS)
------------------------------------------------------------------
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'cdp' AND c.relkind = 'r'
              AND c.relname NOT IN ('api_keys', 'sync_queue') LOOP
    EXECUTE format('ALTER TABLE cdp.%I ENABLE ROW LEVEL SECURITY', r.relname);
    EXECUTE format('ALTER TABLE cdp.%I FORCE ROW LEVEL SECURITY', r.relname);
    EXECUTE format('CREATE POLICY tenant_isolation ON cdp.%I USING (%I = cdp.current_tenant()) WITH CHECK (%2$I = cdp.current_tenant())',
                   r.relname, CASE WHEN r.relname = 'tenants' THEN 'id' ELSE 'tenant_id' END);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA cdp TO cdp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA cdp TO cdp_app;
REVOKE INSERT, UPDATE, DELETE ON cdp.tenants FROM cdp_app;
REVOKE ALL ON cdp.api_keys FROM cdp_app;
REVOKE ALL ON FUNCTION cdp.authenticate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cdp.authenticate(text) TO cdp_app;

SET LOCAL search_path = public;
