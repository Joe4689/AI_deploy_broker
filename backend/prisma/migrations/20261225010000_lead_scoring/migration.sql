-- CreateEnum
CREATE TYPE "ScoringTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "ScoringRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "LeadScoreState" AS ENUM ('SCORED', 'NO_MESSAGES', 'DO_NOT_CONTACT', 'NEEDS_REVIEW');

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "currentScoreId" TEXT;

-- CreateTable
CREATE TABLE "scoring_runs" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "trigger" "ScoringTrigger" NOT NULL,
    "startedById" TEXT,
    "assigneeIds" TEXT[],
    "status" "ScoringRunStatus" NOT NULL DEFAULT 'RUNNING',
    "messagesTotal" INTEGER NOT NULL DEFAULT 0,
    "messagesRead" INTEGER NOT NULL DEFAULT 0,
    "messagesFailed" INTEGER NOT NULL DEFAULT 0,
    "messagesLeft" INTEGER NOT NULL DEFAULT 0,
    "leadsTotal" INTEGER NOT NULL DEFAULT 0,
    "leadsScored" INTEGER NOT NULL DEFAULT 0,
    "leadsNotUpdated" INTEGER NOT NULL DEFAULT 0,
    "providers" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "scoring_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_scores" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "state" "LeadScoreState" NOT NULL,
    "score" INTEGER,
    "contributions" JSONB NOT NULL,
    "features" JSONB NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scoring_runs_brokerageId_status_idx" ON "scoring_runs"("brokerageId", "status");

-- CreateIndex
CREATE INDEX "scoring_runs_brokerageId_startedAt_idx" ON "scoring_runs"("brokerageId", "startedAt");

-- CreateIndex
CREATE INDEX "lead_scores_brokerageId_leadId_scoredAt_idx" ON "lead_scores"("brokerageId", "leadId", "scoredAt");

-- CreateIndex
CREATE UNIQUE INDEX "lead_scores_runId_leadId_key" ON "lead_scores"("runId", "leadId");

-- CreateIndex
CREATE UNIQUE INDEX "leads_currentScoreId_key" ON "leads"("currentScoreId");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_currentScoreId_fkey" FOREIGN KEY ("currentScoreId") REFERENCES "lead_scores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scoring_runs" ADD CONSTRAINT "scoring_runs_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scoring_runs" ADD CONSTRAINT "scoring_runs_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_runId_fkey" FOREIGN KEY ("runId") REFERENCES "scoring_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A state and its number always agree
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_score_matches_state" CHECK (
  CASE "state"
    WHEN 'SCORED' THEN "score" IS NOT NULL AND "score" BETWEEN 0 AND 100
    WHEN 'DO_NOT_CONTACT' THEN "score" IS NOT NULL AND "score" = 0
    ELSE "score" IS NULL
  END
);

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "scoring_runs", "lead_scores" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "scoring_runs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_scoring_runs" ON "scoring_runs"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "lead_scores" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_lead_scores" ON "lead_scores"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
