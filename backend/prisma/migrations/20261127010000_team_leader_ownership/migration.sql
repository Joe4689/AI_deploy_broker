-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'LEAD_REASSIGNED';
ALTER TYPE "ActivityType" ADD VALUE 'LEAD_WITHDRAWN';

-- AlterTable
ALTER TABLE "leads" ADD COLUMN "assignedManually" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "activities" ADD COLUMN "fromUserId" TEXT,
ADD COLUMN "toUserId" TEXT;

-- CreateIndex
CREATE INDEX "activities_brokerageId_fromUserId_occurredAt_idx" ON "activities"("brokerageId", "fromUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "activities_brokerageId_toUserId_occurredAt_idx" ON "activities"("brokerageId", "toUserId", "occurredAt");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
