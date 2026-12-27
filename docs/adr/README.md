# Architecture decisions

Short records of decisions that are costly to reverse. To change one, add a new record that replaces it.

| # | Decision | Status |
|---|---|---|
| [1](0001-keep-the-current-stack.md) | Keep NestJS and PostgreSQL, with no separate queue | Accepted by the owner, 2026-12-25 |
| [2](0002-scoring-runs-on-demand.md) | Read and score on a button press, with a timer later | Accepted by the owner, 2026-12-25. WhatsApp messages are read on arrival since 13 |
| [3](0003-ai-models-behind-m1.md) | Jev 1.16 and GPT-6 Luna behind the M1 service | Accepted by the owner, 2026-12-25 |
| [4](0004-intent-and-slot-list.md) | 24 intents and 13 slots | Accepted by the owner, 2026-12-25 |
| [5](0005-score-rules.md) | Points formula where interest fades and rejections stay | Accepted by the owner, 2026-12-25. Starting score and complaints changed by 12 |
| [6](0006-demo-data-and-privacy.md) | Only invented chats go to outside models | Accepted by the owner, 2026-12-25 |
| [7](0007-editable-points.md) | Each team leader edits their team's points from the site | Accepted by the owner, 2026-12-25 |
| [8](0008-six-new-slots.md) | Six new slots, with no points | Accepted by the owner, 2026-12-25 |
| [9](0009-ai-cost-history.md) | A cost history for the developer, in a file and not on the site | Accepted by the owner, 2026-12-25 |
| [10](0010-short-prices-and-implied-wishes.md) | Read short prices, implied wishes and refusals, with four new slots | Accepted by the owner, 2026-12-27 |
| [11](0011-agent-notes.md) | Agents tag their notes, and the tags move the score | Accepted by the owner, 2026-12-27 |
| [12](0012-lower-start-and-complaints.md) | Start at 40, and separate complaints from opt-outs | Accepted by the owner, 2026-12-27 |
| [13](0013-live-whatsapp-with-baileys.md) | Live WhatsApp messages through Baileys, for the demo | Accepted by the owner, 2026-12-27 |
