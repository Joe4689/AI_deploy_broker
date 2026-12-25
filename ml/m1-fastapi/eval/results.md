# M1 quality on invented messages

Measured on 2026-12-25 through OpenRouter, with invented messages. Made with `python -m eval.run`.

| | Word lists (`keywords`, `rules`) | Jev 1.16 and GPT-6 Luna |
|---|---:|---:|
| Every intent in the message right | 25% (61 of 241) | **88%** (212 of 241) |
| Intent F1 | 0.43 | **0.94** |
| Slots found with the right value | 67% (66 of 98) | **94%** (92 of 98) |
| Sent to a person for review | 125 | **13** |
| Typical time per message | 0.01 s | under 1 s |
| Cost per 1,000 messages | $0 | about $0.18 |

How to read this:

- **Real chats will score lower.** Invented messages are shorter and cleaner than real ones.
- The questions for Jev were adjusted after reading a quarter of the messages. On the other three quarters,
  every intent was right in 86% of messages (156 of 181).
- The intents come from one run (`jev-1.16+q2`). The slots come from a later run of GPT alone (`gpt-6-luna+p4`),
  over the 63 messages that have slots and 6 that do not. The prompt was fixed earlier using mistakes on 53 of
  them, so 94% is mostly on messages the prompt was tuned with. The other 10 were added with this version, and all
  of their 23 slots were right.
- **Six slots were added after that run** (`p5`, [decision 8](../../../docs/adr/0008-six-new-slots.md)). To stay in the
  test budget, `p5` was tried only on the messages about them, listed below. The table above is still `p4`.
- The same message can get a slightly different answer on another run.
- The intent numbers are from the 245 messages that existed then. The word list gets 26% on all 265.

## The six new slots

`p5` read 23 messages: 17 that hold one of the new slots, and 6 that do not or that refuse one. All 56 expected
details were right. Two refused details were read as wanted ("بلاش دور أرضي ومش عايز جنينة"). A rule in the prompt
now covers that, and 5 messages were read again, 4 of them with a refusal: all right.

The word list finds 109 of 143 details (76%) on the whole set, which now has 265 messages.

## The project's slot prompt, as written and as used

`p4` is the project's `Slot_extraction_Prompt.txt` with its examples and descriptions, plus a few rules and one
required list per slot. Both read the same 50 messages, with the same checks on the answers. The run of the
original stopped there, at its cost limit.

| 50 messages, 66 slots | As written | `p4` |
|---|---:|---:|
| Right | 56 | **62** |
| Missed | 4 | 4 |
| Meeting time in another format than M1 uses | 6 | 0 |
| Not expected | 1 | 0 |
| Installment period right | 5 of 5 | 5 of 5 |
| Cost per 1,000 messages | $0.16 | **$0.07** |

`p4` is longer but cheaper, because its instructions come first and are long enough for OpenAI to cache.

## Threshold

Jev's answer counts as yes from 0.70. The table supports that choice.

| Threshold | F1 with this threshold, before keeping two at most |
|---:|---:|
| 0.5 | 0.923 |
| 0.6 | 0.935 |
| 0.7 | 0.936 |
| 0.8 | 0.921 |
| 0.9 | 0.905 |

## Intents

| Intent | Right | Missed | Extra | F1 |
|---|---:|---:|---:|---:|
| `price_inquiry` | 12 | 0 | 2 | 0.92 |
| `availability` | 9 | 2 | 0 | 0.90 |
| `viewing_request` | 11 | 0 | 1 | 0.96 |
| `property_search` | 12 | 0 | 2 | 0.92 |
| `negotiation` | 10 | 1 | 0 | 0.95 |
| `financing` | 10 | 1 | 1 | 0.91 |
| `location_question` | 11 | 0 | 0 | 1.00 |
| `follow_up` | 8 | 2 | 1 | 0.84 |
| `unit_details_inquiry` | 9 | 2 | 4 | 0.75 |
| `developer_or_roi_inquiry` | 10 | 1 | 0 | 0.95 |
| `call_or_meeting_request` | 11 | 0 | 0 | 1.00 |
| `buying_readiness` | 10 | 0 | 0 | 1.00 |
| `price_objection` | 10 | 1 | 0 | 0.95 |
| `product_or_location_mismatch` | 12 | 0 | 1 | 0.96 |
| `decision_maker_blocker` | 11 | 0 | 0 | 1.00 |
| `meeting_cancellation` | 10 | 1 | 0 | 0.95 |
| `timeline_postponement` | 10 | 1 | 0 | 0.95 |
| `passive_brush_off` | 9 | 1 | 0 | 0.95 |
| `not_interested` | 10 | 1 | 0 | 0.95 |
| `opt_out_or_complaint` | 11 | 0 | 2 | 0.92 |
| `wrong_number_or_invalid` | 10 | 0 | 0 | 1.00 |
| `sell_or_trade_in` | 8 | 2 | 0 | 0.89 |
| `other` | 9 | 1 | 1 | 0.90 |

## Messages with a wrong intent

| Message | Expected | Read as |
|---|---|---|
| We need a townhouse or a twin house, fully finished | property_search | property_search, unit_details_inquiry |
| مش عايز شقة، عايز تاون هاوس في مدينتي | property_search | property_search, product_or_location_mismatch |
| How much is the monthly installment? | price_inquiry | price_inquiry, financing |
| العرض ده لسه شغال ولا خلص؟ | availability | no_intent_above_threshold |
| اتباعت ولا لسه؟ | availability | follow_up |
| Do you still have any units left in Hyde Park? | availability | availability, property_search |
| هو المشروع لسه فيه وحدات تسليم فوري؟ | availability | availability, unit_details_inquiry |
| Does it have a garden or a roof? | unit_details_inquiry | no_intent_above_threshold |
| فيها كام حمام؟ | unit_details_inquiry | no_intent_above_threshold |
| لو كاش في فرق؟ | financing | no_intent_above_threshold |
| من الآخر، هتوصلني لكام؟ | negotiation | price_inquiry, negotiation |
| أنا معايا 3 مليون بس، ينفع؟ | negotiation | no_intent_above_threshold |
| What's your best final offer? | negotiation | price_inquiry, negotiation |
| الشركة بتلتزم بمواعيد التسليم؟ | developer_or_roi_inquiry | unit_details_inquiry, developer_or_roi_inquiry |
| فين الصور اللي قلت هتبعتها؟ | follow_up | follow_up, unit_details_inquiry |
| وصلت لحاجة مع المالك؟ | follow_up | no_intent_above_threshold |
| سألتك عن الاستلام وما ردتش | follow_up | follow_up, opt_out_or_complaint |
| في جديد في الموضوع اللي كلمتك فيه؟ | follow_up | no_intent_above_threshold |
| مش دلوقتي، لما أرجع من السفر في الصيف | timeline_postponement | viewing_request, timeline_postponement |
| Let's revisit this in six months | timeline_postponement | no_intent_above_threshold |
| ربنا يسهل | passive_brush_off | other |
| لا شكرا مش عايز | not_interested | no_intent_above_threshold |
| حضرتك غلطان، أنا معرفكش | wrong_number_or_invalid | opt_out_or_complaint, wrong_number_or_invalid |
| ينفع أبدل شقتي بحاجة أكبر؟ | sell_or_trade_in | property_search |
| تقدر تجيبلي مشتري لفيلتي؟ | sell_or_trade_in | no_intent_above_threshold |
| 👍 | other | no_intent_above_threshold |
| غالية عليا، في خصم؟ | price_objection, negotiation | negotiation |
| فين المشروع ومين المطور؟ | location_question, developer_or_roi_inquiry | location_question |
| مش هقدر آجي بكرة، كلمني بالليل | meeting_cancellation, call_or_meeting_request | call_or_meeting_request |

## Messages with a wrong slot

| Message | Missed | Not expected |
|---|---|---|
| مش عايز شقة، عايز تاون هاوس في مدينتي | project Madinaty | location Madinaty |
| الشقة دي لأ، بس وريني غيرها | property_type apartment | |
| تقدر تجيبلي مشتري لفيلتي؟ | property_type villa | |
| بتاخدوا وحدات للإيجار؟ عندي مكتب فاضي | property_type office | |
| خلي المعاينة يوم الأحد بدل السبت | meeting_datetime 2026-12-27 | |
| I'm after a furnished studio, 60 sqm max | area_m2 60, read as 0-60 | |

M1 now reads a range that starts at 0 as its upper limit, which fixes the last one. That change came after the run.
