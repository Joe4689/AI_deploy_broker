# 4. 24 intents and 13 slots

**Context.** The M1 guide and the repo use 10 intents and 11 slots. The points table needs 23 intents, and the
labelled data uses 13 slots.

**Decision.** Use the thesis list of 23 intents, plus `listing_forward`, which the repo already has, at 0
points. Add the slots `project` and `meeting_datetime`. Keep the repo's name `area_m2` for the thesis slot
`area`, because it states the unit.

**Consequences.** The lists in M1, the backend and the web app change together. Old readings stay valid,
because every old name still exists. A MARBERTv2 provider maps `area` to `area_m2`.

**Cost to reverse.** Medium: stored readings use these names.
