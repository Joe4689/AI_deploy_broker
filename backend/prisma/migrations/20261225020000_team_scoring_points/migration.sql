-- AlterTable
ALTER TABLE "lead_scores" ADD COLUMN     "rulesId" TEXT;

-- CreateTable
CREATE TABLE "scoring_rules" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "points" JSONB NOT NULL,
    "savedById" TEXT,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scoring_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "scoring_rules_teamId_version_key" ON "scoring_rules"("teamId", "version");

-- AddForeignKey
ALTER TABLE "lead_scores" ADD CONSTRAINT "lead_scores_rulesId_fkey" FOREIGN KEY ("rulesId") REFERENCES "scoring_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scoring_rules" ADD CONSTRAINT "scoring_rules_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scoring_rules" ADD CONSTRAINT "scoring_rules_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scoring_rules" ADD CONSTRAINT "scoring_rules_savedById_fkey" FOREIGN KEY ("savedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The application role can add and read versions, but never change or delete one: old scores point at them
REVOKE ALL ON TABLE "scoring_rules" FROM brokeriq_app;
GRANT SELECT, INSERT ON TABLE "scoring_rules" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "scoring_rules" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_scoring_rules" ON "scoring_rules"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
