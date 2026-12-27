# 12. Start at 40, and separate complaints from opt-outs

**Context.** With a start of 50, a client who said nothing useful was already Warm, and few leads became Cold.
`opt_out_or_complaint` also set the score to 0 for a client who only complained about a slow answer.

**Decision.**

- **Every lead starts at 40.** On the labelled chats this gives a clearer split between Hot, Warm and Cold than 50.
- **`opt_out`** keeps the old rule: score 0 and do not contact. **`broker_complaint`** is new: −10, and the team leader
  gets a notification.
- **A client who postponed scores 35 at most,** so they stay Cold, until they show interest again.
- **Details count even when no intent is found,** as in "3 bedrooms, 150 meters".

**Rejected.** A start of 35 or 30: a client who never refused anything would turn Cold just by being quiet for a week.

**Consequences.** This replaces the start of 50 in [decision 5](0005-score-rules.md) and in Chapter 4, which also needs
the 25 intents. The labelled data for MARBERTv2 has one label for opt-outs and complaints, so its examples have to be
split. Points that a team saved before get −10 for a complaint. Old scores keep their rules version.

**Cost to reverse.** Low for the numbers. Joining the two intents again would need another data migration.
