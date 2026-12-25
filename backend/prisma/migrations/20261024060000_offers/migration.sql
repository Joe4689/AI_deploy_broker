-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'OFFER';

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('PROPOSED', 'ACCEPTED', 'REJECTED', 'SUPERSEDED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "offers" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "unitCode" TEXT,
    "floor" INTEGER,
    "areaSqm" INTEGER NOT NULL,
    "totalPrice" DECIMAL(14,2) NOT NULL,
    "downPaymentAmount" DECIMAL(14,2) NOT NULL,
    "installmentYears" INTEGER NOT NULL,
    "discountPercent" DECIMAL(5,2),
    "maintenanceDeposit" DECIMAL(14,2),
    "deliveryDate" TIMESTAMP(3),
    "paymentPlanNotes" TEXT,
    "status" "OfferStatus" NOT NULL DEFAULT 'PROPOSED',
    "clientResponseNote" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "offers_leadId_propertyId_version_key" ON "offers"("leadId", "propertyId", "version");

-- CreateIndex
CREATE INDEX "offers_brokerageId_leadId_status_idx" ON "offers"("brokerageId", "leadId", "status");

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "offers" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "offers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_offers" ON "offers"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- At most one ACCEPTED offer per lead (backstop for the service-level check)
CREATE UNIQUE INDEX "offers_one_accepted_per_lead" ON "offers"("leadId") WHERE "status" = 'ACCEPTED';
