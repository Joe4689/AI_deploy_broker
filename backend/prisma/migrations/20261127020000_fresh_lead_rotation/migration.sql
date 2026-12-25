-- AlterTable
ALTER TABLE "brokerages" ADD COLUMN "freshLeadLifetimeMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN "rotationCursorUserId" TEXT;

-- Enforce positive fresh-lead lifetime
ALTER TABLE "brokerages" ADD CONSTRAINT "brokerages_freshLeadLifetimeMinutes_check" CHECK ("freshLeadLifetimeMinutes" > 0);

-- CreateIndex
CREATE INDEX "leads_brokerageId_status_assignedAt_idx" ON "leads"("brokerageId", "status", "assignedAt");
