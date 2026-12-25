-- DropIndex
DROP INDEX IF EXISTS "leads_assignedToId_status_idx";

-- DropIndex
DROP INDEX IF EXISTS "leads_nextFollowUpAt_idx";

-- DropIndex
DROP INDEX IF EXISTS "activities_leadId_occurredAt_idx";

-- DropIndex
DROP INDEX IF EXISTS "follow_ups_userId_status_dueAt_idx";

-- CreateTable
CREATE TABLE "brokerages" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brokerages_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "teams" ADD COLUMN "brokerageId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "brokerageId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN "brokerageId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "leads" DROP COLUMN "email",
DROP COLUMN "phone",
ADD COLUMN "brokerageId" TEXT NOT NULL,
ADD COLUMN "emailEncrypted" TEXT,
ADD COLUMN "emailHash" TEXT,
ADD COLUMN "phoneEncrypted" TEXT NOT NULL,
ADD COLUMN "phoneHash" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "activities" ADD COLUMN "brokerageId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "follow_ups" ADD COLUMN "brokerageId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "brokerages_slug_key" ON "brokerages"("slug");

-- CreateIndex
CREATE INDEX "teams_brokerageId_idx" ON "teams"("brokerageId");

-- CreateIndex
CREATE INDEX "users_brokerageId_idx" ON "users"("brokerageId");

-- CreateIndex
CREATE INDEX "campaigns_brokerageId_idx" ON "campaigns"("brokerageId");

-- CreateIndex
CREATE INDEX "leads_brokerageId_assignedToId_status_idx" ON "leads"("brokerageId", "assignedToId", "status");

-- CreateIndex
CREATE INDEX "leads_brokerageId_nextFollowUpAt_idx" ON "leads"("brokerageId", "nextFollowUpAt");

-- CreateIndex
CREATE INDEX "leads_brokerageId_phoneHash_idx" ON "leads"("brokerageId", "phoneHash");

-- CreateIndex
CREATE INDEX "activities_brokerageId_leadId_occurredAt_idx" ON "activities"("brokerageId", "leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "follow_ups_brokerageId_userId_status_dueAt_idx" ON "follow_ups"("brokerageId", "userId", "status", "dueAt");

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ==========================================
-- Tenant Isolation & Row-Level Security (RLS)
-- ==========================================

-- Create application role if it does not exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'brokeriq_app') THEN
    CREATE ROLE brokeriq_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

-- Schema and table permissions for the application role
GRANT USAGE ON SCHEMA public TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO brokeriq_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO brokeriq_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO brokeriq_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO brokeriq_app;

-- Enable RLS on tenant tables

-- 1. brokerages
ALTER TABLE "brokerages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_brokerages" ON "brokerages"
  FOR ALL
  USING ("id" = current_setting('app.brokerage_id', true))
  WITH CHECK ("id" = current_setting('app.brokerage_id', true));

-- 2. users
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_users" ON "users"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- 3. teams
ALTER TABLE "teams" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_teams" ON "teams"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- 4. campaigns
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_campaigns" ON "campaigns"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- 5. leads
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_leads" ON "leads"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- 6. activities
ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_activities" ON "activities"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- 7. follow_ups
ALTER TABLE "follow_ups" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_follow_ups" ON "follow_ups"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
