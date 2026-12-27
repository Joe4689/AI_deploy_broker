-- CreateEnum
CREATE TYPE "VoiceAudioStatus" AS ENUM ('SAVING', 'SAVED', 'FAILED');

-- CreateEnum
CREATE TYPE "TranscriptStatus" AS ENUM ('WAITING', 'DONE', 'FAILED');

-- AlterEnum
ALTER TYPE "ScoringTrigger" ADD VALUE 'MESSAGE';

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "whatsappMessageId" TEXT;

-- CreateTable
CREATE TABLE "voice_notes" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "audioStatus" "VoiceAudioStatus" NOT NULL DEFAULT 'SAVING',
    "audioEncrypted" BYTEA,
    "transcriptStatus" "TranscriptStatus" NOT NULL DEFAULT 'WAITING',
    "confidence" DOUBLE PRECISION,
    "transcriberVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_senders" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hiddenIdHash" TEXT NOT NULL,
    "name" TEXT,
    "leadId" TEXT,
    "ignored" BOOLEAN NOT NULL DEFAULT false,
    "lastMessageAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_senders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "voice_notes_activityId_key" ON "voice_notes"("activityId");

-- CreateIndex
CREATE INDEX "voice_notes_brokerageId_transcriptStatus_idx" ON "voice_notes"("brokerageId", "transcriptStatus");

-- CreateIndex
CREATE INDEX "whatsapp_senders_brokerageId_userId_idx" ON "whatsapp_senders"("brokerageId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_senders_userId_hiddenIdHash_key" ON "whatsapp_senders"("userId", "hiddenIdHash");

-- CreateIndex
CREATE UNIQUE INDEX "activities_leadId_direction_whatsappMessageId_key" ON "activities"("leadId", "direction", "whatsappMessageId");

-- AddForeignKey
ALTER TABLE "voice_notes" ADD CONSTRAINT "voice_notes_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_notes" ADD CONSTRAINT "voice_notes_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_senders" ADD CONSTRAINT "whatsapp_senders_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_senders" ADD CONSTRAINT "whatsapp_senders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_senders" ADD CONSTRAINT "whatsapp_senders_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voice_notes", "whatsapp_senders" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "voice_notes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_voice_notes" ON "voice_notes"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "whatsapp_senders" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_whatsapp_senders" ON "whatsapp_senders"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
