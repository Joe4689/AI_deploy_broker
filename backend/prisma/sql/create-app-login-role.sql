-- Creates the brokeriq_app_login role and grants it membership in brokeriq_app.
-- Usage with psql:
--   psql -d <database_url> -v app_password='<your_secure_password>' -f prisma/sql/create-app-login-role.sql

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brokeriq_app_login') THEN
    CREATE ROLE brokeriq_app_login WITH LOGIN;
  END IF;
END $$;

ALTER ROLE brokeriq_app_login WITH LOGIN PASSWORD :'app_password';
GRANT brokeriq_app TO brokeriq_app_login;
