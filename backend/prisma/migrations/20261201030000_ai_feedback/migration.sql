-- CreateEnum
CREATE TYPE "AiFeedbackTarget" AS ENUM ('INTENT', 'SLOT', 'PROFILE_UPDATE', 'SCORE', 'SUGGESTION', 'REACTION');

-- CreateTable
CREATE TABLE "ai_feedback" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "target" "AiFeedbackTarget" NOT NULL,
    "leadId" TEXT NOT NULL,
    "activityId" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_feedback_brokerageId_target_createdAt_idx" ON "ai_feedback"("brokerageId", "target", "createdAt");

-- AddForeignKey
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_feedback" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "ai_feedback" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_ai_feedback" ON "ai_feedback"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
