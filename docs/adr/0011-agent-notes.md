# 11. Agents tag their notes, and the tags move the score

**Context.** Calls and visits never reach the chat, so the score missed them. The owner asked for notes that agents
write by hand and that change the score.

**Decision.** A note can have one tag, and the tag has the points. The text of a note is never sent to a model.

| Tag | Counts as | Points |
|---|---|---:|
| Ready to reserve | `buying_readiness` | +30, limited to +20 |
| Wants a visit | `viewing_request` | +30, limited to +20 |
| Made an offer | `negotiation` | +15 |
| Must ask the family | `decision_maker_blocker` | −5 |
| Didn't like the unit | `product_or_location_mismatch` | −10 |
| Postponed | `timeline_postponement` | −15 |
| Bought elsewhere | `not_interested` | −30, limited to −20 |
| Just a note | | 0 |

- **An agent can write a new tag.** GPT suggests the closest intent from the tag's name and description, and the agent
  confirms it or picks another. It then has the points of that intent in the team's table and needs no approval.
- **An agent can set the points of a new tag,** from −20 to +20. It adds 0 until the team leader approves it, once per
  tag.
- **The team leader** can change, reject or remove any of the team's tags. A rejected tag stays on its notes with 0
  points.
- **All notes together add or take 20 points at most,** so the chat still decides most of the score.
- **Time works as in the chat:** positive points halve every 48 hours and negative points stay. A tag counts once, at
  its latest note. When the chat already gave the points of the same intent, the note only adds what is missing.
- A note can be undone. It stays in the list with the name of its writer.

**Rejected.** Free points on a note: nothing to check, and two agents would score the same call differently. A model
that scores the text of a note: no way to see why. Approval for every tag: slow, and a matched tag only has points
that the team already agreed on.

**Consequences.** The name and description of a new tag go to GPT when it is on, so the form asks agents to leave names
and numbers out. Phones, links and emails are removed as well.

**Cost to reverse.** Low: without tags a note has no effect. One table and four columns stay behind.
