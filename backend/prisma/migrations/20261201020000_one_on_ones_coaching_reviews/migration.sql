-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'ONE_ON_ONE_PLANNED';

-- CreateEnum
CREATE TYPE "CoachingReviewReason" AS ENUM ('SLOW_FIRST_REPLY', 'WON_EXAMPLE', 'OTHER');

-- CreateEnum
CREATE TYPE "CoachingReviewStatus" AS ENUM ('TO_REVIEW', 'REVIEWED');

-- CreateEnum
CREATE TYPE "CoachingFeedbackRating" AS ENUM ('KEEP', 'WORK_ON');

-- CreateTable
CREATE TABLE "one_on_ones" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamLeaderId" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "one_on_ones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "one_on_ones_duration_min_check" CHECK ("durationMin" >= 15 AND "durationMin" <= 120)
);

-- CreateTable
CREATE TABLE "one_on_one_agenda_items" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "oneOnOneId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "one_on_one_agenda_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "one_on_one_agenda_items_text_length_check" CHECK (char_length("text") >= 1 AND char_length("text") <= 200)
);

-- CreateTable
CREATE TABLE "coaching_reviews" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "teamLeaderId" TEXT NOT NULL,
    "brokerId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "reason" "CoachingReviewReason" NOT NULL,
    "status" "CoachingReviewStatus" NOT NULL DEFAULT 'TO_REVIEW',
    "feedbackRating" "CoachingFeedbackRating",
    "feedbackMessage" TEXT,
    "feedbackAddToOneOnOne" BOOLEAN NOT NULL DEFAULT false,
    "feedbackSavedAt" TIMESTAMP(3),
    "coachingSessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coaching_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coaching_reviews_feedback_message_length_check" CHECK ("feedbackMessage" IS NULL OR char_length("feedbackMessage") <= 2000)
);

-- CreateTable
CREATE TABLE "coaching_review_comments" (
    "id" TEXT NOT NULL,
    "brokerageId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "afterActivityId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coaching_review_comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coaching_review_comments_text_length_check" CHECK (char_length("text") >= 1 AND char_length("text") <= 1000)
);

-- CreateIndex
CREATE INDEX "one_on_ones_brokerageId_teamLeaderId_brokerId_createdAt_idx" ON "one_on_ones"("brokerageId", "teamLeaderId", "brokerId", "createdAt");

-- CreateIndex
CREATE INDEX "one_on_one_agenda_items_brokerageId_oneOnOneId_createdAt_idx" ON "one_on_one_agenda_items"("brokerageId", "oneOnOneId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "coaching_reviews_coachingSessionId_key" ON "coaching_reviews"("coachingSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "coaching_reviews_one_to_review_per_lead" ON "coaching_reviews"("leadId") WHERE "status" = 'TO_REVIEW';

-- CreateIndex
CREATE INDEX "coaching_reviews_brokerageId_teamLeaderId_status_createdAt_idx" ON "coaching_reviews"("brokerageId", "teamLeaderId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "coaching_reviews_brokerageId_leadId_idx" ON "coaching_reviews"("brokerageId", "leadId");

-- CreateIndex
CREATE INDEX "coaching_review_comments_brokerageId_reviewId_createdAt_idx" ON "coaching_review_comments"("brokerageId", "reviewId", "createdAt");

-- AddForeignKey
ALTER TABLE "one_on_ones" ADD CONSTRAINT "one_on_ones_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_on_ones" ADD CONSTRAINT "one_on_ones_teamLeaderId_fkey" FOREIGN KEY ("teamLeaderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_on_ones" ADD CONSTRAINT "one_on_ones_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_on_one_agenda_items" ADD CONSTRAINT "one_on_one_agenda_items_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "one_on_one_agenda_items" ADD CONSTRAINT "one_on_one_agenda_items_oneOnOneId_fkey" FOREIGN KEY ("oneOnOneId") REFERENCES "one_on_ones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_reviews" ADD CONSTRAINT "coaching_reviews_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_reviews" ADD CONSTRAINT "coaching_reviews_teamLeaderId_fkey" FOREIGN KEY ("teamLeaderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_reviews" ADD CONSTRAINT "coaching_reviews_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_reviews" ADD CONSTRAINT "coaching_reviews_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_reviews" ADD CONSTRAINT "coaching_reviews_coachingSessionId_fkey" FOREIGN KEY ("coachingSessionId") REFERENCES "coaching_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_review_comments" ADD CONSTRAINT "coaching_review_comments_brokerageId_fkey" FOREIGN KEY ("brokerageId") REFERENCES "brokerages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_review_comments" ADD CONSTRAINT "coaching_review_comments_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "coaching_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_review_comments" ADD CONSTRAINT "coaching_review_comments_afterActivityId_fkey" FOREIGN KEY ("afterActivityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Permissions for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "one_on_ones" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "one_on_one_agenda_items" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "coaching_reviews" TO brokeriq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "coaching_review_comments" TO brokeriq_app;

-- Enable Row Level Security (RLS)
ALTER TABLE "one_on_ones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_one_on_ones" ON "one_on_ones"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "one_on_one_agenda_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_one_on_one_agenda_items" ON "one_on_one_agenda_items"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "coaching_reviews" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_coaching_reviews" ON "coaching_reviews"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));

ALTER TABLE "coaching_review_comments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_coaching_review_comments" ON "coaching_review_comments"
  FOR ALL
  USING ("brokerageId" = current_setting('app.brokerage_id', true))
  WITH CHECK ("brokerageId" = current_setting('app.brokerage_id', true));
