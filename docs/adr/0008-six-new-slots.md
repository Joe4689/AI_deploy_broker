# 8. Six new slots

**Context.** Clients say things that the 13 slots of [decision 4](0004-intent-and-slot-list.md) cannot hold, such as
"two floors, with a garden and a pool". The broker did not see them.

**Decision.** Add six slots. They are saved and shown to the broker, and add no points to the score.

| Slot | Values |
|---|---|
| `features` | `garden`, `pool`, `roof`, `terrace`, `sea_view`, `open_view`, `street_front`, `north_facing`, `parking`, `elevator` |
| `floor` | The floor the unit is on: a number, `ground`, `typical` or `last` |
| `levels` | Number of floors inside the unit |
| `bathrooms` | A number |
| `plan_years` | Length of the payment plan, in years |
| `purpose` | `live`, `rent_out`, `invest`, `business` |

`features` from several messages add up. In every other slot the newest message wins.

**Consequences.** The original slot prompt left the length of a payment plan out, and now it is `plan_years`. The
thesis slot table and the labelled data for MARBERTv2 have 13 slots, so both need these six before a MARBERTv2
slot model can fill them. Until then such a model leaves them empty, which nothing depends on.

**Cost to reverse.** Low: no database change and no effect on scores.
