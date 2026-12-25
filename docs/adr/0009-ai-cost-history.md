# 9. A history of what the AI models cost

**Context.** The owner wants to follow what was paid for Jev and GPT over a period. M1 only wrote the cost of a
call to its log. OpenRouter's key endpoint gives totals for the current day, week and month, with no other dates.

**Decision.** Each paid call becomes one row in a new table, `ai_calls`: the brokerage, the model, the cost that
OpenRouter reported and the time. Team leaders see it on the **AI costs** page, for any dates.

- M1 returns `paid_calls` with every answer, also with an error: Jev can be paid for while GPT fails.
- A call that reports no cost, such as a timeout, is saved with an empty cost and shown apart from the total.
- A row holds no client, message or user. The application can add rows but not change or delete them.
- A day starts at midnight in Cairo.
- The demo rebuilds its database at each start, so it keeps this table in `backend/.demo/ai-calls.json`, which git
  ignores.

**Rejected.** Reading OpenRouter's activity report: it needs an account management key, which can do far more than
read costs. Working out the cost from prices and message length: it drifts from the real bill.

**Consequences.** The history starts with this version. Quality tests run by hand (`eval.run`) are not in it, and
neither is an answer that arrives after the backend stopped waiting, so `M1_TIMEOUT_MS` should stay above M1's own
limit of 12 seconds. OpenRouter's bill stays the final number.

**Cost to reverse.** Low: drop the table and the page. Nothing else reads them.
