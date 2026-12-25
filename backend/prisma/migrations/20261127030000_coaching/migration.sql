-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'COACHING_SESSION';
ALTER TYPE "NotificationType" ADD VALUE 'COACHING_ITEM_DUE';
ALTER TYPE "NotificationType" ADD VALUE 'COACHING_ITEM_DONE';

-- CreateEnum
CREATE TYPE "CoachingTopic" AS ENUM (
  'CALL_HANDLING',
  'OBJECTION_HANDLING',
  'PROPERTY_KNOWLEDGE',
  'FOLLOW_UP_DISCIPLINE',
  'NEGOTIATION',
  'CLOSING',
  'CRM_USAGE',
  'OTHER'
);

-- CreateEnum
CREATE TYPE "CoachingItemStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "coaching_sessions" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamLeaderId" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "topic" "CoachingTopic" NOT NULL,
    "notes" TEXT NOT NULL,
    "leadId" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coaching_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coaching_sessions_notes_length_check" CHECK (char_length("notes") <= 4000)
);

-- CreateTable
CREATE TABLE "coaching_action_items" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "CoachingItemStatus" NOT NULL DEFAULT 'OPEN',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coaching_action_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coaching_action_items_title_length_check" CHECK (char_length("title") <= 300)
);

-- CreateIndex
CREATE INDEX "coaching_sessions_brokerageId_brokerId_createdAt_idx" ON "coaching_sessions"("brokerageId", "brokerId", "createdAt");

-- CreateIndex
CREATE INDEX "coaching_sessions_brokerage_tl_broker_created_idx" ON "coaching_sessions"("brokerageId", "teamLeaderId", "brokerId", "createdAt");

-- CreateIndex
CREATE INDEX "coaching_action_items_brokerageId_brokerId_status_dueAt_idx" ON "coaching_action_items"("brokerageId", "brokerId", "status", "dueAt");

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_teamLeaderId_fkey" FOREIGN KEY ("teamLeaderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_action_items" ADD CONSTRAINT "coaching_action_items_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_action_items" ADD CONSTRAINT "coaching_action_items_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "coaching_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_action_items" ADD CONSTRAINT "coaching_action_items_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "coaching_sessions" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "coaching_action_items" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "coaching_sessions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_coaching_sessions" ON "coaching_sessions"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "coaching_action_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_coaching_action_items" ON "coaching_action_items"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
