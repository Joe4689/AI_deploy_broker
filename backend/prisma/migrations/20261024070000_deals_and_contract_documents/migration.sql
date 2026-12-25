-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'DEAL_CLOSED';

-- CreateEnum
CREATE TYPE "ContractDocumentStatus" AS ENUM ('PENDING_UPLOAD', 'UPLOADED');

-- CreateTable
CREATE TABLE "deals" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "closedById" TEXT NOT NULL,
    "contractNumber" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL,
    "finalPrice" DECIMAL(14,2) NOT NULL,
    "downPaymentAmount" DECIMAL(14,2) NOT NULL,
    "installmentYears" INTEGER NOT NULL,
    "commissionPercent" DECIMAL(5,2),
    "commissionAmount" DECIMAL(14,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_documents" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "ContractDocumentStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "uploadedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deals_leadId_key" ON "deals"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "deals_offerId_key" ON "deals"("offerId");

-- CreateIndex
CREATE INDEX "deals_brokerageId_closedById_signedAt_idx" ON "deals"("brokerageId", "closedById", "signedAt");

-- CreateIndex
CREATE UNIQUE INDEX "contract_documents_storageKey_key" ON "contract_documents"("storageKey");

-- CreateIndex
CREATE INDEX "contract_documents_brokerageId_dealId_idx" ON "contract_documents"("brokerageId", "dealId");

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_documents" ADD CONSTRAINT "contract_documents_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_documents" ADD CONSTRAINT "contract_documents_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_documents" ADD CONSTRAINT "contract_documents_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "deals" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "contract_documents" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_deals" ON "deals"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "contract_documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_contract_documents" ON "contract_documents"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
