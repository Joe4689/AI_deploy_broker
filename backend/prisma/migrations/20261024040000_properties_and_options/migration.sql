-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'PROPERTIES_SHARED';

-- CreateEnum
CREATE TYPE "FinishingType" AS ENUM ('CORE_AND_SHELL', 'SEMI_FINISHED', 'FULLY_FINISHED', 'FURNISHED');

-- CreateEnum
CREATE TYPE "ShareChannel" AS ENUM ('WHATSAPP', 'CALL', 'IN_PERSON');

-- CreateEnum
CREATE TYPE "PropertyFeedback" AS ENUM ('PENDING', 'INTERESTED', 'NOT_INTERESTED', 'NEEDS_INFO', 'VISIT_REQUESTED');

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "developerName" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "properties" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "propertyType" "PropertyType" NOT NULL,
    "bedrooms" INTEGER,
    "bathrooms" INTEGER,
    "areaSqm" INTEGER NOT NULL,
    "priceMin" DECIMAL(14,2) NOT NULL,
    "priceMax" DECIMAL(14,2) NOT NULL,
    "downPaymentPercent" INTEGER,
    "installmentYears" INTEGER,
    "finishing" "FinishingType",
    "deliveryDate" TIMESTAMP(3),
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "imageUrls" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "properties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_options" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "sentById" TEXT NOT NULL,
    "channel" "ShareChannel" NOT NULL,
    "sendCount" INTEGER NOT NULL DEFAULT 1,
    "firstSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "feedback" "PropertyFeedback" NOT NULL DEFAULT 'PENDING',
    "feedbackNote" TEXT,
    "feedbackAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "property_options_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_brokerageId_area_idx" ON "projects"("brokerageId", "area");

-- CreateIndex
CREATE INDEX "properties_brokerageId_isAvailable_propertyType_idx" ON "properties"("brokerageId", "isAvailable", "propertyType");

-- CreateIndex
CREATE INDEX "properties_brokerageId_priceMin_idx" ON "properties"("brokerageId", "priceMin");

-- CreateIndex
CREATE UNIQUE INDEX "property_options_leadId_propertyId_key" ON "property_options"("leadId", "propertyId");

-- CreateIndex
CREATE INDEX "property_options_brokerageId_leadId_idx" ON "property_options"("brokerageId", "leadId");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_options" ADD CONSTRAINT "property_options_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_options" ADD CONSTRAINT "property_options_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_options" ADD CONSTRAINT "property_options_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_options" ADD CONSTRAINT "property_options_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "projects" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "properties" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "property_options" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_projects" ON "projects"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "properties" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_properties" ON "properties"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "property_options" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_property_options" ON "property_options"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
