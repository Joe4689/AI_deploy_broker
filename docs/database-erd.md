# BrokerIQ database — entity-relationship diagrams

PostgreSQL database, 28 tables, defined in [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma)
and built by the migrations in [`backend/prisma/migrations`](../backend/prisma/migrations).

**How to read the diagrams** (crow's-foot notation):

| Symbol | Meaning |
|---|---|
| `\|\|` | exactly one |
| `o\|` / `\|o` | zero or one |
| `o{` / `}o` | zero or many |
| PK / FK / UK | primary key / foreign key / unique |

**One rule that applies to every table:** every table except `brokerages` has a `brokerageId`
foreign key to `brokerages`. That is the tenant boundary: PostgreSQL row-level security only
returns rows whose `brokerageId` matches the signed-in user's brokerage. To keep the diagrams
readable, those 27 lines to `brokerages` are drawn only in the Organization diagram.

Types: `string` is PostgreSQL `text`, `decimal` is `numeric(14,2)` for money (`numeric(12,2)` for
lead budgets, `numeric(5,2)` for percentages), `datetime` is `timestamp`, `string[]` is `text[]`.
Upper-case types (e.g. `LeadStatus`) are PostgreSQL enums, listed at the end. Every `id` is a
CUID string.

## 1. Overview

All 28 tables and how they connect. Columns are in the detailed diagrams below. `users` also
links to most tables as author or owner; those links are shown in the detailed diagrams.

```mermaid
%%{init: {"er": {"layoutDirection": "LR"}}}%%
erDiagram
    brokerages ||--o{ teams : "has"
    brokerages ||--o{ users : "employs"
    teams |o--o{ users : "has members"
    users ||--o| teams : "leads"
    users ||--o{ refresh_tokens : "signs in with"
    users ||--o{ notifications : "receives"
    brokerages ||--o{ campaigns : "runs"
    campaigns |o--o{ leads : "brings"
    users |o--o{ leads : "is assigned"
    leads ||--o{ activities : "has"
    leads ||--o{ follow_ups : "has"
    activities ||--o| message_analyses : "analysed by AI"
    leads ||--o{ ai_feedback : "gets"
    users |o--o{ scoring_runs : "starts"
    scoring_runs ||--o{ lead_scores : "produces"
    leads ||--o{ lead_scores : "is scored in"
    teams ||--o{ scoring_rules : "sets points in"
    scoring_rules |o--o{ lead_scores : "points used"
    projects ||--o{ properties : "contains"
    leads ||--o{ property_options : "is shown"
    properties ||--o{ property_options : "shown as"
    leads ||--o{ site_visits : "visits"
    projects ||--o{ site_visits : "visited at"
    leads ||--o{ offers : "receives"
    properties ||--o{ offers : "offered in"
    leads ||--o| deals : "closes as"
    offers ||--o| deals : "accepted into"
    deals ||--o{ contract_documents : "has"
    teams ||--o{ team_targets : "aims for"
    team_targets ||--o{ broker_targets : "split into"
    users ||--o{ coaching_sessions : "is coached in"
    coaching_sessions ||--o{ coaching_action_items : "assigns"
    users ||--o{ one_on_ones : "meets in"
    one_on_ones ||--o{ one_on_one_agenda_items : "has"
    leads ||--o{ coaching_reviews : "reviewed in"
    coaching_reviews ||--o{ coaching_review_comments : "has"
    coaching_sessions |o--o| coaching_reviews : "becomes"
```

## 2. Organization and access

Brokerages, their teams and users, sign-in sessions, ad campaigns and notifications.

```mermaid
erDiagram
    brokerages {
        string id PK
        string name
        string slug UK
        boolean isActive
        int freshLeadLifetimeMinutes "minutes before an untouched lead rotates"
        string rotationCursorUserId "last user given a lead"
        datetime createdAt
        datetime updatedAt
    }
    teams {
        string id PK
        string name
        string brokerageId FK
        string leaderId FK, UK "one team per leader"
        datetime createdAt
        datetime updatedAt
    }
    users {
        string id PK
        string email UK
        string passwordHash "bcrypt"
        string fullName
        string phone
        Role role
        Seniority seniority
        boolean isActive
        string brokerageId FK
        string teamId FK
        int failedLoginCount
        datetime lockedUntil
        datetime passwordChangedAt "revokes older sessions"
        datetime createdAt
        datetime updatedAt
    }
    refresh_tokens {
        string id PK
        string userId FK
        string brokerageId FK
        string tokenHash UK "only the hash is stored"
        string familyId "rotation family"
        datetime expiresAt
        datetime revokedAt
        string replacedById
        string userAgent
        string ip
        datetime createdAt
    }
    campaigns {
        string id PK
        string name
        CampaignPlatform platform
        string externalId
        string brokerageId FK
        datetime createdAt
        datetime updatedAt
    }
    notifications {
        string id PK
        string brokerageId FK
        string userId FK
        NotificationType type
        string title
        string body
        string leadId FK
        string entityId
        string dedupeKey "unique per user"
        datetime readAt
        datetime createdAt
    }
    leads {
        string id PK "see diagram 3"
    }

    brokerages ||--o{ teams : "has"
    brokerages ||--o{ users : "employs"
    brokerages ||--o{ campaigns : "runs"
    brokerages ||--o{ refresh_tokens : "scopes"
    brokerages ||--o{ notifications : "scopes"
    brokerages ||--o{ leads : "owns"
    teams |o--o{ users : "has members"
    users ||--o| teams : "leads"
    users ||--o{ refresh_tokens : "signs in with"
    users ||--o{ notifications : "receives"
    leads |o--o{ notifications : "about"
    campaigns |o--o{ leads : "brings"
```

## 3. Leads, activity and AI

A lead is a potential client. Everything that happens to a lead (calls, WhatsApp messages, notes,
stage changes, reassignments) is an `activities` row. Each inbound client message gets one
`message_analyses` row with the M1 AI result, and brokers' corrections are kept in `ai_feedback`.
A WhatsApp voice note is an activity with a `voice_notes` row, which holds the encrypted sound. `whatsapp_senders`
remembers who a person with a hidden number is ([ADR 13](adr/0013-live-whatsapp-with-baileys.md)).
A `scoring_runs` row is one [scoring run](scoring/plan.md), and `lead_scores` holds its result for each lead.
`scoring_rules` holds the points each team leader saved for their team.

```mermaid
erDiagram
    leads {
        string id PK
        string fullName
        string phoneEncrypted "AES-256-GCM encrypted"
        string phoneHash "blind index for search"
        string emailEncrypted "AES-256-GCM encrypted"
        string emailHash "blind index"
        LeadStatus status
        LeadPriority priority
        float score "copy of the current score, for sorting"
        string currentScoreId FK, UK
        decimal budgetMin
        decimal budgetMax
        string[] preferredAreas
        PropertyType propertyType
        string notes
        string lostReason
        string brokerageId FK
        string campaignId FK
        string assignedToId FK
        datetime assignedAt
        boolean assignedManually "own lead, exempt from rotation"
        datetime lastContactedAt
        datetime nextFollowUpAt
        datetime createdAt
        datetime updatedAt
    }
    activities {
        string id PK
        string brokerageId FK
        string leadId FK
        string userId FK "who did it"
        ActivityType type
        ActivityDirection direction
        CallOutcome callOutcome
        int durationSeconds
        string content
        LeadStatus fromStatus
        LeadStatus toStatus
        string fromUserId FK "reassigned from"
        string toUserId FK "reassigned to"
        datetime occurredAt
        datetime createdAt
    }
    follow_ups {
        string id PK
        string brokerageId FK
        string leadId FK
        string userId FK
        FollowUpType type
        datetime dueAt
        string note
        FollowUpStatus status
        datetime completedAt
        datetime createdAt
        datetime updatedAt
    }
    voice_notes {
        string id PK
        string brokerageId FK
        string activityId FK, UK
        int seconds
        string mimeType
        VoiceAudioStatus audioStatus
        bytes audioEncrypted "AES-256-GCM encrypted"
        TranscriptStatus transcriptStatus "the text is in activities.content"
        float confidence
        string transcriberVersion
        datetime createdAt
    }
    whatsapp_senders {
        string id PK
        string brokerageId FK
        string userId FK "whose WhatsApp it is"
        string hiddenIdHash "blind index"
        string name "chosen on WhatsApp"
        string leadId FK "null until the broker picks one"
        boolean ignored "not a client"
        datetime lastMessageAt
        datetime createdAt
    }
    message_analyses {
        string id PK
        string brokerageId FK
        string leadId FK
        string activityId FK, UK "one per message"
        MessageAnalysisStatus status
        int attempts
        string lastError
        string traceId
        string[] intents
        json intentScores
        json slots "budget, area, type..."
        boolean abstained
        string abstainReason
        string[] warnings
        string modelVersion
        string normalizerVersion
        string calibrationVersion
        string intentProvider
        string intentProviderVersion
        datetime suggestionsResolvedAt "applied or dismissed"
        datetime createdAt
        datetime updatedAt
    }
    ai_feedback {
        string id PK
        string brokerageId FK
        string userId FK
        AiFeedbackTarget target
        string leadId FK
        string activityId FK
        json payload "the correction"
        datetime createdAt
    }
    scoring_runs {
        string id PK
        string brokerageId FK
        ScoringTrigger trigger
        string startedById FK "null for the timer"
        string[] assigneeIds "brokers covered"
        ScoringRunStatus status
        int messagesTotal
        int messagesRead
        int messagesFailed
        int messagesLeft "over the limit"
        int leadsTotal
        int leadsScored
        int leadsNotUpdated
        json providers "names and versions used"
        string error "code, never message text"
        datetime startedAt
        datetime heartbeatAt
        datetime finishedAt
    }
    lead_scores {
        string id PK
        string brokerageId FK
        string leadId FK "one per lead and run"
        string runId FK
        LeadScoreState state
        int score "0-100, null when not scored"
        json contributions "code, points, time, message"
        json features "inputs at that time"
        string rulesVersion
        string rulesId FK "null for the thesis points"
        datetime scoredAt
    }
    scoring_rules {
        string id PK
        string brokerageId FK
        string teamId FK
        int version "1, 2, 3 per team"
        json points
        string savedById FK
        datetime savedAt
    }
    users {
        string id PK "see diagram 2"
    }
    campaigns {
        string id PK "see diagram 2"
    }

    campaigns |o--o{ leads : "brings"
    users |o--o{ leads : "is assigned"
    leads ||--o{ activities : "has"
    users ||--o{ activities : "logs"
    users |o--o{ activities : "reassigned from"
    users |o--o{ activities : "reassigned to"
    leads ||--o{ follow_ups : "has"
    users ||--o{ follow_ups : "owns"
    leads ||--o{ message_analyses : "has"
    activities ||--o| voice_notes : "has the sound in"
    users ||--o{ whatsapp_senders : "hears from"
    leads |o--o{ whatsapp_senders : "writes as"
    activities ||--o| message_analyses : "analysed by AI"
    leads ||--o{ ai_feedback : "gets"
    users ||--o{ ai_feedback : "gives"
    activities |o--o{ ai_feedback : "about"
    users |o--o{ scoring_runs : "starts"
    scoring_runs ||--o{ lead_scores : "produces"
    leads ||--o{ lead_scores : "is scored in"
    lead_scores |o--o| leads : "current score of"
    users |o--o{ scoring_rules : "saves"
    scoring_rules |o--o{ lead_scores : "points used"
```

## 4. Properties and the sales pipeline

The sales path of a lead: properties are sent (`property_options`), visited (`site_visits`),
offered (`offers`) and finally sold (`deals`, with its signed `contract_documents`).

```mermaid
erDiagram
    projects {
        string id PK
        string brokerageId FK
        string name
        string developerName
        string city
        string area
        string description
        datetime createdAt
        datetime updatedAt
    }
    properties {
        string id PK
        string brokerageId FK
        string projectId FK
        string title
        PropertyType propertyType
        int bedrooms
        int bathrooms
        int areaSqm
        decimal priceMin
        decimal priceMax
        int downPaymentPercent
        int installmentYears
        FinishingType finishing
        datetime deliveryDate
        boolean isAvailable
        string description
        string[] imageUrls
        datetime createdAt
        datetime updatedAt
    }
    property_options {
        string id PK
        string brokerageId FK
        string leadId FK "unique with propertyId"
        string propertyId FK
        string sentById FK
        ShareChannel channel
        int sendCount
        datetime firstSentAt
        datetime lastSentAt
        PropertyFeedback feedback
        string feedbackNote
        datetime feedbackAt
        datetime createdAt
        datetime updatedAt
    }
    site_visits {
        string id PK
        string brokerageId FK
        string leadId FK
        string projectId FK
        string propertyId FK
        string userId FK
        datetime scheduledAt
        int durationMinutes
        string meetingPoint
        string note
        SiteVisitStatus status
        int rescheduleCount
        VisitOutcome outcome
        string outcomeNote
        string cancelReason
        datetime completedAt
        datetime createdAt
        datetime updatedAt
    }
    offers {
        string id PK
        string brokerageId FK
        string leadId FK "one ACCEPTED offer per lead"
        string propertyId FK
        string createdById FK
        int version "unique per lead and property"
        string unitCode
        int floor
        int areaSqm
        decimal totalPrice
        decimal downPaymentAmount
        int installmentYears
        decimal discountPercent
        decimal maintenanceDeposit
        datetime deliveryDate
        string paymentPlanNotes
        OfferStatus status
        string clientResponseNote
        datetime respondedAt
        datetime createdAt
        datetime updatedAt
    }
    deals {
        string id PK
        string brokerageId FK
        string leadId FK, UK "one deal per lead"
        string offerId FK, UK
        string propertyId FK
        string closedById FK
        string contractNumber
        datetime signedAt
        decimal finalPrice
        decimal downPaymentAmount
        int installmentYears
        decimal commissionPercent
        decimal commissionAmount
        string notes
        datetime createdAt
        datetime updatedAt
    }
    contract_documents {
        string id PK
        string brokerageId FK
        string dealId FK
        string uploadedById FK
        string storageKey UK "S3 object key"
        string fileName
        string contentType
        int sizeBytes
        ContractDocumentStatus status
        datetime uploadedAt
        datetime createdAt
    }
    leads {
        string id PK "see diagram 3"
    }
    users {
        string id PK "see diagram 2"
    }

    projects ||--o{ properties : "contains"
    leads ||--o{ property_options : "is shown"
    properties ||--o{ property_options : "shown as"
    users ||--o{ property_options : "sends"
    leads ||--o{ site_visits : "visits"
    projects ||--o{ site_visits : "visited at"
    properties |o--o{ site_visits : "visited unit"
    users ||--o{ site_visits : "hosts"
    leads ||--o{ offers : "receives"
    properties ||--o{ offers : "offered in"
    users ||--o{ offers : "creates"
    leads ||--o| deals : "closes as"
    offers ||--o| deals : "accepted into"
    properties ||--o{ deals : "sold in"
    users ||--o{ deals : "closes"
    deals ||--o{ contract_documents : "has"
    users ||--o{ contract_documents : "uploads"
```

## 5. Team performance and coaching

What a team leader uses: quarterly targets split per broker, coaching sessions with action items,
one-on-one meetings with an agenda, and reviews of a broker's conversation with a lead.

```mermaid
erDiagram
    team_targets {
        string id PK
        string brokerageId FK
        string teamId FK "unique with quarterStart"
        date quarterStart
        int dealsTarget
        decimal salesValueEgp
        string setByLabel
        datetime splitSavedAt
        string splitSavedById FK
        datetime createdAt
        datetime updatedAt
    }
    broker_targets {
        string id PK
        string brokerageId FK
        string teamTargetId FK "unique with userId"
        string userId FK
        int dealsTarget
        datetime createdAt
        datetime updatedAt
    }
    coaching_sessions {
        string id PK
        string brokerageId FK
        string teamLeaderId FK
        string brokerId FK
        CoachingTopic topic
        string notes
        string leadId FK
        datetime acknowledgedAt
        datetime createdAt
    }
    coaching_action_items {
        string id PK
        string brokerageId FK
        string sessionId FK
        string brokerId FK
        string title
        datetime dueAt
        CoachingItemStatus status
        datetime completedAt
        datetime createdAt
        datetime updatedAt
    }
    one_on_ones {
        string id PK
        string brokerageId FK
        string teamLeaderId FK
        string brokerId FK
        datetime scheduledAt
        int durationMin
        datetime createdAt
        datetime updatedAt
    }
    one_on_one_agenda_items {
        string id PK
        string brokerageId FK
        string oneOnOneId FK
        string text
        boolean done
        datetime createdAt
    }
    coaching_reviews {
        string id PK
        string brokerageId FK
        string teamLeaderId FK
        string brokerId FK
        string leadId FK "one open review per lead"
        CoachingReviewReason reason
        CoachingReviewStatus status
        CoachingFeedbackRating feedbackRating
        string feedbackMessage
        boolean feedbackAddToOneOnOne
        datetime feedbackSavedAt
        string coachingSessionId FK, UK
        datetime createdAt
        datetime updatedAt
    }
    coaching_review_comments {
        string id PK
        string brokerageId FK
        string reviewId FK
        string afterActivityId FK "comment placed after this message"
        string text
        datetime createdAt
    }
    teams {
        string id PK "see diagram 2"
    }
    users {
        string id PK "see diagram 2"
    }
    leads {
        string id PK "see diagram 3"
    }
    activities {
        string id PK "see diagram 3"
    }

    teams ||--o{ team_targets : "aims for"
    users |o--o{ team_targets : "saved split"
    team_targets ||--o{ broker_targets : "split into"
    users ||--o{ broker_targets : "owns"
    users ||--o{ coaching_sessions : "coaches"
    users ||--o{ coaching_sessions : "is coached in"
    leads |o--o{ coaching_sessions : "about"
    coaching_sessions ||--o{ coaching_action_items : "assigns"
    users ||--o{ coaching_action_items : "must do"
    users ||--o{ one_on_ones : "leads"
    users ||--o{ one_on_ones : "attends"
    one_on_ones ||--o{ one_on_one_agenda_items : "has"
    users ||--o{ coaching_reviews : "reviews"
    users ||--o{ coaching_reviews : "is reviewed in"
    leads ||--o{ coaching_reviews : "reviewed in"
    coaching_sessions |o--o| coaching_reviews : "becomes"
    coaching_reviews ||--o{ coaching_review_comments : "has"
    activities ||--o{ coaching_review_comments : "commented after"
```

## Rules the diagrams cannot show

- **Two partial unique indexes** (added in migrations, not expressible in the Prisma schema):
  at most one `ACCEPTED` offer per lead, and at most one `TO_REVIEW` coaching review per lead.
- **Composite unique keys:** `property_options (leadId, propertyId)`, `offers (leadId, propertyId, version)`,
  `activities (leadId, direction, whatsappMessageId)`, `whatsapp_senders (userId, hiddenIdHash)`,
  `team_targets (teamId, quarterStart)`, `broker_targets (teamTargetId, userId)`, `notifications (userId, dedupeKey)`.
- **Deletes:** deleting a lead deletes its activities, follow-ups, property options, visits, offers,
  deal, AI analyses, AI feedback and coaching reviews (cascade); notifications and coaching sessions
  about it keep their row with `leadId` set to null.
- **Indexes:** almost every index starts with `brokerageId`, so each brokerage's queries stay fast
  as other brokerages grow.

## Enums

| Enum | Values |
|---|---|
| Role | BROKER, TEAM_LEADER, SALES_MANAGER, MARKETING_MANAGER |
| Seniority | JUNIOR, MID, SENIOR |
| CampaignPlatform | FACEBOOK, INSTAGRAM, TIKTOK, GOOGLE, OTHER |
| LeadStatus | NEW, CONTACTED, QUALIFIED, PROPERTIES_SENT, SITE_VISIT, NEGOTIATION, WON, LOST |
| LeadPriority | LOW, MEDIUM, HIGH |
| PropertyType | APARTMENT, VILLA, TOWNHOUSE, TWIN_HOUSE, DUPLEX, PENTHOUSE, CHALET, OFFICE, RETAIL, OTHER |
| ActivityType | CALL, WHATSAPP, NOTE, STATUS_CHANGE, PROPERTIES_SHARED, SITE_VISIT, OFFER, DEAL_CLOSED, LEAD_REASSIGNED, LEAD_WITHDRAWN |
| ActivityDirection | OUTBOUND, INBOUND |
| CallOutcome | ANSWERED, NO_ANSWER, BUSY, WRONG_NUMBER, CALLBACK_REQUESTED |
| FollowUpType | CALL, WHATSAPP, MEETING |
| FollowUpStatus | PENDING, DONE, CANCELLED |
| MessageAnalysisStatus | PENDING, DONE, FAILED |
| ScoringTrigger | MANUAL, SCHEDULED, MESSAGE |
| VoiceAudioStatus | SAVING, SAVED, FAILED |
| TranscriptStatus | WAITING, DONE, FAILED |
| ScoringRunStatus | RUNNING, COMPLETED, FAILED |
| LeadScoreState | SCORED, NO_MESSAGES, DO_NOT_CONTACT, NEEDS_REVIEW |
| AiFeedbackTarget | INTENT, SLOT, PROFILE_UPDATE, SCORE, SUGGESTION, REACTION |
| FinishingType | CORE_AND_SHELL, SEMI_FINISHED, FULLY_FINISHED, FURNISHED |
| ShareChannel | WHATSAPP, CALL, IN_PERSON |
| PropertyFeedback | PENDING, INTERESTED, NOT_INTERESTED, NEEDS_INFO, VISIT_REQUESTED |
| SiteVisitStatus | SCHEDULED, COMPLETED, NO_SHOW, CANCELLED |
| VisitOutcome | VERY_INTERESTED, INTERESTED, NOT_INTERESTED, NEEDS_ANOTHER_VISIT |
| OfferStatus | PROPOSED, ACCEPTED, REJECTED, SUPERSEDED, WITHDRAWN |
| ContractDocumentStatus | PENDING_UPLOAD, UPLOADED |
| NotificationType | FOLLOW_UP_DUE, SITE_VISIT_UPCOMING, LEAD_ASSIGNED, LEAD_REASSIGNED_AWAY, LEAD_WITHDRAWN, COACHING_SESSION, COACHING_ITEM_DUE, COACHING_ITEM_DONE, NUDGE, ONE_ON_ONE_PLANNED |
| CoachingTopic | CALL_HANDLING, OBJECTION_HANDLING, PROPERTY_KNOWLEDGE, FOLLOW_UP_DISCIPLINE, NEGOTIATION, CLOSING, CRM_USAGE, OTHER |
| CoachingItemStatus | OPEN, DONE, CANCELLED |
| CoachingReviewReason | SLOW_FIRST_REPLY, WON_EXAMPLE, OTHER |
| CoachingReviewStatus | TO_REVIEW, REVIEWED |
| CoachingFeedbackRating | KEEP, WORK_ON |
