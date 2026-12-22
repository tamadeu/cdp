-- Roda uma vez, na criacao do banco local. Em producao, troque a senha.
CREATE ROLE cdp_app NOLOGIN;
CREATE ROLE cdp_api LOGIN PASSWORD 'cdp_api' IN ROLE cdp_app;
