-- CreateEnum
CREATE TYPE "NoteTagStatus" AS ENUM ('ACTIVE', 'WAITING', 'REJECTED', 'REMOVED');

-- AlterEnum
ALTER TYPE "PropertyType" ADD VALUE 'STUDIO';
ALTER TYPE "PropertyType" ADD VALUE 'CLINIC';
ALTER TYPE "PropertyType" ADD VALUE 'FNB';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'BROKER_COMPLAINT';
ALTER TYPE "NotificationType" ADD VALUE 'NOTE_TAG_WAITING';

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "noteTagId" TEXT,
ADD COLUMN     "readyTag" TEXT,
ADD COLUMN     "undoneAt" TIMESTAMP(3),
ADD COLUMN     "undoneById" TEXT;

-- CreateTable
CREATE TABLE "note_tags" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "intent" TEXT,
    "points" INTEGER,
    "reason" TEXT,
    "suggestedIntent" TEXT,
    "status" "NoteTagStatus" NOT NULL,
    "createdById" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "note_tags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "note_tags_brokerageId_teamId_status_idx" ON "note_tags"("brokerageId", "teamId", "status");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_noteTagId_fkey" FOREIGN KEY ("noteTagId") REFERENCES "note_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_undoneById_fkey" FOREIGN KEY ("undoneById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A tag takes its points from an intent or has its own, never both
ALTER TABLE "note_tags" ADD CONSTRAINT "note_tags_one_source"
  CHECK (("intent" IS NULL OR "points" IS NULL) AND ("points" IS NULL OR "points" BETWEEN -20 AND 20));
CREATE UNIQUE INDEX "note_tags_team_name" ON "note_tags"("teamId", lower("name")) WHERE "status" <> 'REMOVED';

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "note_tags" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "note_tags" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_note_tags" ON "note_tags"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

-- "opt_out_or_complaint" is now two intents. An old reading cannot say which one it was, so it stays the
-- careful one: do not contact
UPDATE "message_analyses" SET
  "intents" = array_replace("intents", 'opt_out_or_complaint', 'opt_out'),
  "intentScores" = CASE
    WHEN "intentScores" ? 'opt_out_or_complaint'
    THEN ("intentScores" - 'opt_out_or_complaint')
      || jsonb_build_object('opt_out', "intentScores" -> 'opt_out_or_complaint')
    ELSE "intentScores"
  END
WHERE 'opt_out_or_complaint' = ANY("intents") OR "intentScores" ? 'opt_out_or_complaint';
UPDATE "lead_scores"
SET "contributions" = replace("contributions"::text, '"opt_out_or_complaint"', '"opt_out"')::jsonb
WHERE "contributions"::text LIKE '%"opt_out_or_complaint"%';
-- Teams that saved their own points get the new intent at its starting points
UPDATE "scoring_rules" SET "points" = jsonb_set("points", '{intents,broker_complaint}', '-10')
WHERE NOT ("points" -> 'intents') ? 'broker_complaint';
