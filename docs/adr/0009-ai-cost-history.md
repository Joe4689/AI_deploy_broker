# 9. A cost history for the developer, in a file

**Context.** The owner wants to follow, as the developer, what was paid for Jev and GPT over a period. It must not
appear on the site. M1 only wrote the cost of a call to its log, which the demo does not show.

**Decision.** M1 adds one line per paid call to `ml/m1-fastapi/costs.jsonl`: time, model and the cost that OpenRouter
reported. `python -m app.costs` adds them up for any dates, by day, week or month. Git ignores the file, and it holds
no message, client or key. A call that reports no cost, such as a timeout, is counted apart from the total.

**Rejected.** A page on the site with a database table: brokers and team leaders do not need it, and the demo
rebuilds its database at every start. Reading OpenRouter's activity report: it needs an account management key,
which can do far more than read costs.

**Consequences.** The history starts with this version and covers one computer. Quality tests (`eval.run`) are in
it too. A hosted M1 needs a lasting disk and `M1_COST_FILE`. OpenRouter's bill stays the final number.

**Cost to reverse.** Low: delete one file of code.
