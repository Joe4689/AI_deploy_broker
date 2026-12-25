-- CreateEnum
CREATE TYPE "ActivityDirection" AS ENUM ('OUTBOUND', 'INBOUND');

-- CreateEnum
CREATE TYPE "MessageAnalysisStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- AlterTable
ALTER TABLE "activities" ADD COLUMN "direction" "ActivityDirection" NOT NULL DEFAULT 'OUTBOUND';

-- CreateTable
CREATE TABLE "message_analyses" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "status" "MessageAnalysisStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "traceId" TEXT,
    "intents" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "intentScores" JSONB,
    "slots" JSONB,
    "abstained" BOOLEAN,
    "abstainReason" TEXT,
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "modelVersion" TEXT,
    "normalizerVersion" TEXT,
    "calibrationVersion" TEXT,
    "intentProvider" TEXT,
    "intentProviderVersion" TEXT,
    "suggestionsResolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "message_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "message_analyses_activityId_key" ON "message_analyses"("activityId");

-- CreateIndex
CREATE INDEX "message_analyses_brokerageId_leadId_createdAt_idx" ON "message_analyses"("brokerageId", "leadId", "createdAt");

-- CreateIndex
CREATE INDEX "message_analyses_brokerageId_status_updatedAt_idx" ON "message_analyses"("brokerageId", "status", "updatedAt");

-- AddForeignKey
ALTER TABLE "message_analyses" ADD CONSTRAINT "message_analyses_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_analyses" ADD CONSTRAINT "message_analyses_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_analyses" ADD CONSTRAINT "message_analyses_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "message_analyses" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "message_analyses" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_message_analyses" ON "message_analyses"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
