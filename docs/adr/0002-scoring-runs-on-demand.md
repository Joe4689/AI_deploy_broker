# 2. Read and score on a button press, with a timer later

> Since [13](0013-live-whatsapp-with-baileys.md), messages that arrive from WhatsApp are read and scored at once.

**Context.** The thesis design processes messages in a batch every 5 hours. The demo needs a visible,
immediate result. Today M1 reads each message as it is logged.

**Decision.** One press reads all unread messages and then scores. Brokers score their own leads, team leaders
their team's. The press and the timer call the same code, and a run records which one started it.

**Rejected.** Reading on arrival and only scoring on the press: the button would no longer run what the timer
will run.

**Consequences.** AI suggestions appear after a press, not straight after logging. A run needs progress,
overlap protection and a message limit.

**Cost to reverse.** Low.
