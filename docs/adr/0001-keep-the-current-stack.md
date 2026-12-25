# 1. Keep NestJS and PostgreSQL, with no separate queue

**Context.** The M1 guide describes a Django backend with a WhatsApp webhook and a PostgreSQL table used as
the queue. The repo has a tested NestJS backend on PostgreSQL that already stores messages and one analysis
row per message.

**Decision.** Keep NestJS. Take the guide's idea, not its framework: the analysis rows are the durable list
of work. A scoring run executes inside the backend process.

**Rejected.** Rewriting in Django: a large rewrite for the same behaviour. Adding Redis or a job queue: one more
service to run, for one job that a person starts by hand.

**Consequences.** A backend restart stops the current run. No message is lost, and the next press continues.
With several backend servers or long runs, move the work to a separate process that reads the same tables.

**Cost to reverse.** Low for the queue, high for the framework.
