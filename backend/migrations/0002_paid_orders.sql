-- Pedidos pagos e não cancelados, ligados ao cliente atual de cada cadastro.
CREATE VIEW cdp.paid_orders WITH (security_invoker = true) AS
SELECT e.tenant_id, l.customer_id, e.id, e.occurred_at, coalesce(e.amount_cents, 0) AS amount_cents
  FROM cdp.events e
  JOIN cdp.identity_links l ON l.tenant_id = e.tenant_id AND l.profile_id = e.profile_id AND l.ended_at IS NULL
 WHERE e.type = 'order_paid'
   AND NOT EXISTS (SELECT 1 FROM cdp.events x WHERE x.tenant_id = e.tenant_id
         AND x.dedup_key = replace(e.dedup_key, 'order_paid:', 'order_canceled:'));
GRANT SELECT ON cdp.paid_orders TO cdp_app;
