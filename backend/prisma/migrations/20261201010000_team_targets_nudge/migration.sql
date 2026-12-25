-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'NUDGE';

-- CreateTable
CREATE TABLE "team_targets" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "quarterStart" DATE NOT NULL,
    "dealsTarget" INTEGER NOT NULL,
    "salesValueEgp" DECIMAL(14,2),
    "setByLabel" TEXT,
    "splitSavedAt" TIMESTAMP(3),
    "splitSavedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_targets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "team_targets_deals_target_non_negative" CHECK ("dealsTarget" >= 0)
);

-- CreateTable
CREATE TABLE "broker_targets" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamTargetId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dealsTarget" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "broker_targets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_targets_deals_target_non_negative" CHECK ("dealsTarget" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "team_targets_teamId_quarterStart_key" ON "team_targets"("teamId", "quarterStart");

-- CreateIndex
CREATE INDEX "team_targets_brokerageId_teamId_quarterStart_idx" ON "team_targets"("brokerageId", "teamId", "quarterStart");

-- CreateIndex
CREATE UNIQUE INDEX "broker_targets_teamTargetId_userId_key" ON "broker_targets"("teamTargetId", "userId");

-- CreateIndex
CREATE INDEX "broker_targets_brokerageId_userId_idx" ON "broker_targets"("brokerageId", "userId");

-- AddForeignKey
ALTER TABLE "team_targets" ADD CONSTRAINT "team_targets_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_targets" ADD CONSTRAINT "team_targets_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_targets" ADD CONSTRAINT "team_targets_splitSavedById_fkey" FOREIGN KEY ("splitSavedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broker_targets" ADD CONSTRAINT "broker_targets_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broker_targets" ADD CONSTRAINT "broker_targets_teamTargetId_fkey" FOREIGN KEY ("teamTargetId") REFERENCES "team_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "broker_targets" ADD CONSTRAINT "broker_targets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "team_targets" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "broker_targets" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "team_targets" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_team_targets" ON "team_targets"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "broker_targets" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_broker_targets" ON "broker_targets"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
