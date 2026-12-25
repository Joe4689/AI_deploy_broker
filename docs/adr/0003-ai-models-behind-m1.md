# 3. Jev 1.16 and GPT-6 Luna behind the M1 service

**Context.** The trained MARBERTv2 model is not accurate enough yet. Until it is, hosted models are used
through OpenRouter, and the switch back must be simple.

**Decision.** Jev reads intents and GPT-6 Luna reads slots. Both sit behind M1's existing HTTP contract, each
chosen by its own setting. Versions are pinned. When a provider fails, M1 says so. It never answers from
another provider silently.

| Choice | Why |
|---|---|
| Jev 1.16 rather than 1.14 | 1.16 is supported until at least December 2028. The thesis tested 1.14, whose retirement is expected |
| GPT-6 Luna rather than GPT-5.4 Mini | About 7 times cheaper on input and 9 times on output, with fixed-format JSON |
| GPT-6.1 Terra as fallback choice | 10 times Luna's price. Considered only if Luna misses too many slots in the quality check |

**Rejected.** One GPT call for both jobs: simpler, but it drops Jev, which the thesis selected and which gives
a probability per intent. Calling OpenRouter from the backend: it would spread model details and the key.

**Consequences.** Two outside calls per message. If either fails, the message stays unread. Neither model has
been measured on this kind of text, so milestone 2 does that first.

**Cost to reverse.** Low: a setting.
