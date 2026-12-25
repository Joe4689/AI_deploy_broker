-- CreateTable
CREATE TABLE "ai_calls" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "costUsd" DECIMAL(14,10),
    "calledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_calls_brokerageId_calledAt_idx" ON "ai_calls"("brokerageId", "calledAt");

-- AddForeignKey
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The application role can add and read calls, but never change or delete one
REVOKE ALL ON TABLE "ai_calls" FROM brokeriq_app;
GRANT SELECT, INSERT ON TABLE "ai_calls" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "ai_calls" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_ai_calls" ON "ai_calls"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
