# 10. Short prices, implied wishes and refusals

**Context.** An audit of the readings found four gaps. Clients leave units out ("budget 7", "قسط ٥٠"). They say a wish
without naming it ("we marry in summer"). They refuse things, and a refusal was dropped or read as a wish. They name
a compound without its area.

**Decision.**

- **Short prices.** A number with no unit gets one from the detail it belongs to, and only inside these limits.
  Outside them it stays unread. The value is marked as inferred, and the broker is asked to check it.

  | Detail | Bare number | Read as |
  |---|---|---|
  | `total_price` | 1 to 100 | Millions |
  | `down_payment` | 1 to 30, or 100 to 999 | Millions, or thousands |
  | `monthly_installment` | 10 to 999 | Thousands |
  | `price_per_m2` | 10 to 500 | Thousands |
  | `resale_over` | 0.1 to 30, or 100 to 999 | Millions, or thousands |

  "5 700" is 5.7 million for a total price or a down payment only.
- **Implied wishes.** GPT may choose from a fixed set of values of `delivery_date`, `finishing` and `purpose`, and must
  quote the client's words. The value is marked as inferred.
- **Four new slots, with no points:** `outdoor_area_m2`, `price_per_m2`, `resale_over` and `excluded`, which holds what
  the client refuses and of which kind. That makes 23 slots.
- **Places.** A known compound also gives its area, marked as calculated. The table is in
  `ml/m1-fastapi/app/vocabulary.py`.
- **More types.** `fnb` and `other`. A type the list does not have is shown in the client's words, not as an apartment.
- **Threshold.** Jev's answer counts from 0.60, not 0.70. On the invented messages both give the same quality, and
  0.60 leaves fewer messages with no intent.

**Rejected.** A fixed list of phrases for implied wishes: clients say the same wish in too many ways. Free guessing:
nobody could check it.

**Consequences.** Broker and client words stay apart: a calculated or inferred value is labelled on the site. The
labelled data for MARBERTv2 has 13 slots, so ten are missing there. The table of compounds needs a check by someone
who knows the market.

**Cost to reverse.** Low: the limits, the table and the prompt are in M1.
