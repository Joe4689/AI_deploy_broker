# M1 quality on invented messages

Measured on 2026-12-27 through OpenRouter, with 308 invented messages. Made with `python -m eval.run`.

| | Word lists (`keywords`, `rules`) | Jev 1.16 and GPT-6 Luna |
|---|---:|---:|
| Every intent in the message right | 27% (78 of 284) | **81%** (231 of 284) |
| Intent F1 | 0.46 | **0.90** |
| Slots found with the right value | 83% (168 of 203) | **95%** (191 of 201) |
| Slots found that nobody expected | 14 | 7 |
| Sent to a person for review | 154 | **21** |
| Typical time per message | 0.01 s | 1.3 s |
| Cost per 1,000 messages | $0 | $0.18 |

How to read this:

- **Real chats will score lower.** Invented messages are shorter and cleaner than real ones.
- **81% is not comparable with the 88% of 2026-12-25.** The set grew from 245 to 308 messages, and the new ones are
  harder. On the first 245, every intent is now right in 85% (204 of 241). Part of the drop is one extra intent next to
  the right one, mostly `broker_complaint` and `unit_details_inquiry`.
- **After this run, the questions about opt-outs and complaints were made stricter.** The 18 messages about opting out
  and not being interested were read again: 17 were right, and none was read as a complaint any more. The tables below
  are from before that change.
- The prompt and the questions were adjusted with mistakes on these messages, so the numbers are on the kind side.
- Two more details were added to the expected answers after the run of the hosted models, so its total is 201.
- The same message can get a slightly different answer on another run.
- Six slots appear in three messages or fewer. Their numbers say little.

## Tags that agents write

GPT read 9 invented tags, in Arabic and English. It matched all 6 clear ones to the intent a person would choose. It gave
no intent to one that said nothing about the client, and to one that tried to give the model orders. On one with no
clear answer it said that it was not sure.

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

Jev's answer counts as yes from 0.60. From 0.6 to 0.9 the quality is the same within a run's normal changes, and a
lower threshold leaves fewer messages without an intent.

| Threshold | F1 with this threshold, before keeping two at most |
|---:|---:|
| 0.5 | 0.876 |
| 0.6 | 0.895 |
| 0.7 | 0.898 |
| 0.8 | 0.907 |
| 0.9 | 0.897 |

## Intents

| Intent | Right | Missed | Extra | F1 |
|---|---:|---:|---:|---:|
| `price_inquiry` | 13 | 1 | 2 | 0.90 |
| `availability` | 12 | 2 | 0 | 0.92 |
| `viewing_request` | 11 | 0 | 0 | 1.00 |
| `property_search` | 35 | 0 | 7 | 0.91 |
| `negotiation` | 10 | 1 | 3 | 0.83 |
| `financing` | 10 | 6 | 3 | 0.69 |
| `location_question` | 11 | 0 | 0 | 1.00 |
| `follow_up` | 9 | 1 | 2 | 0.86 |
| `unit_details_inquiry` | 11 | 4 | 7 | 0.67 |
| `developer_or_roi_inquiry` | 12 | 1 | 1 | 0.92 |
| `call_or_meeting_request` | 12 | 0 | 0 | 1.00 |
| `buying_readiness` | 10 | 0 | 1 | 0.95 |
| `price_objection` | 10 | 1 | 0 | 0.95 |
| `product_or_location_mismatch` | 12 | 0 | 1 | 0.96 |
| `decision_maker_blocker` | 11 | 0 | 0 | 1.00 |
| `meeting_cancellation` | 10 | 1 | 0 | 0.95 |
| `timeline_postponement` | 11 | 1 | 0 | 0.96 |
| `passive_brush_off` | 9 | 1 | 1 | 0.90 |
| `not_interested` | 10 | 1 | 0 | 0.95 |
| `opt_out` | 8 | 0 | 0 | 1.00 |
| `broker_complaint` | 5 | 0 | 8 | 0.56 |
| `wrong_number_or_invalid` | 10 | 0 | 0 | 1.00 |
| `sell_or_trade_in` | 8 | 2 | 1 | 0.84 |
| `other` | 9 | 1 | 1 | 0.90 |

## Slots

| Slot | Right | Missed | Not expected |
|---|---:|---:|---:|
| `area_m2` | 6 | 1 | 0 |
| `bathrooms` | 3 | 0 | 0 |
| `bedrooms` | 10 | 1 | 0 |
| `delivery_date` | 7 | 0 | 0 |
| `down_payment` | 5 | 0 | 0 |
| `excluded` | 8 | 0 | 4 |
| `features` | 17 | 2 | 0 |
| `finishing` | 6 | 0 | 0 |
| `floor` | 8 | 0 | 0 |
| `levels` | 3 | 0 | 0 |
| `location` | 20 | 0 | 0 |
| `meeting_datetime` | 11 | 0 | 1 |
| `monthly_installment` | 7 | 0 | 0 |
| `outdoor_area_m2` | 2 | 0 | 0 |
| `payment_type` | 8 | 3 | 0 |
| `plan_years` | 3 | 0 | 0 |
| `price_per_m2` | 1 | 0 | 0 |
| `project` | 4 | 0 | 0 |
| `property_type` | 42 | 3 | 0 |
| `purpose` | 6 | 0 | 2 |
| `resale_over` | 1 | 0 | 0 |
| `total_price` | 13 | 0 | 0 |

## Messages with a wrong intent

| Message | Expected | Read as |
|---|---|---|
| We need a townhouse or a twin house, fully finished | property_search | property_search, unit_details_inquiry |
| مش عايز شقة، عايز تاون هاوس في مدينتي | property_search | property_search, product_or_location_mismatch |
| How much is the monthly installment? | price_inquiry | price_inquiry, financing |
| العرض ده لسه شغال ولا خلص؟ | availability | no_intent_above_threshold |
| اتباعت ولا لسه؟ | availability | availability, follow_up |
| Do you still have any units left in Hyde Park? | availability | availability, property_search |
| هو المشروع لسه فيه وحدات تسليم فوري؟ | availability | availability, unit_details_inquiry |
| الاستلام إمتى؟ | unit_details_inquiry | unit_details_inquiry, developer_or_roi_inquiry |
| Does it have a garden or a roof? | unit_details_inquiry | no_intent_above_threshold |
| فيها كام حمام؟ | unit_details_inquiry | no_intent_above_threshold |
| لو كاش في فرق؟ | financing | negotiation |
| من الآخر، هتوصلني لكام؟ | negotiation | price_inquiry, negotiation |
| أنا معايا 3 مليون بس، ينفع؟ | negotiation | property_search |
| هاخدها لو عملتوها 5 مليون | negotiation | negotiation, buying_readiness |
| What's your best final offer? | negotiation | price_inquiry, negotiation |
| الشركة بتلتزم بمواعيد التسليم؟ | developer_or_roi_inquiry | unit_details_inquiry, developer_or_roi_inquiry |
| فين الصور اللي قلت هتبعتها؟ | follow_up | follow_up, unit_details_inquiry |
| وصلت لحاجة مع المالك؟ | follow_up | no_intent_above_threshold |
| سألتك عن الاستلام وما ردتش | follow_up | follow_up, broker_complaint |
| Still waiting for the payment plan | follow_up | financing, follow_up |
| اعتذر عن المكالمة، مش فاضي | meeting_cancellation | meeting_cancellation, passive_brush_off |
| Let's revisit this in six months | timeline_postponement | no_intent_above_threshold |
| ربنا يسهل | passive_brush_off | other |
| لا شكرا مش عايز | not_interested | no_intent_above_threshold |
| بطل تبعتلي لو سمحت | opt_out | opt_out, broker_complaint |
| كفاية رسايل بقى، دي إزعاج | opt_out | opt_out, broker_complaint |
| لو كلمتني تاني هعملك بلوك | opt_out | opt_out, broker_complaint |
| This is spam, don't contact me again | opt_out | opt_out, broker_complaint |
| أنا مسألتش عن عقارات أصلا | wrong_number_or_invalid | broker_complaint, wrong_number_or_invalid |
| I never asked about any property | wrong_number_or_invalid | broker_complaint, wrong_number_or_invalid |
| حضرتك غلطان، أنا معرفكش | wrong_number_or_invalid | broker_complaint, wrong_number_or_invalid |
| ينفع أبدل شقتي بحاجة أكبر؟ | sell_or_trade_in | property_search |
| تقدر تجيبلي مشتري لفيلتي؟ | sell_or_trade_in | no_intent_above_threshold |
| 👍 | other | no_intent_above_threshold |
| غالية عليا، في خصم؟ | price_objection, negotiation | negotiation |
| فين المشروع ومين المطور؟ | location_question, developer_or_roi_inquiry | location_question |
| مش هقدر آجي بكرة، كلمني بالليل | meeting_cancellation, call_or_meeting_request | call_or_meeting_request |
| أقدر أدفع قسط 30 ألف في الشهر | financing | property_search |
| القسط 45 ألف كل 3 شهور مناسب ليا | financing | no_intent_above_threshold |
| معايا 600 ألف مقدم والباقي 90 ألف ربع سنوي | financing | no_intent_above_threshold |
| I can pay 1.5M down and 200k every six months | financing | negotiation |
| قسط 400 ألف في السنة كويس ليا | financing | property_search |
| عايز شقة 3 غرف وحمامين في الدور التاني أو التالت | property_search | property_search, unit_details_inquiry |
| عايزة شقة أسكن فيها، آخر دور بروف | property_search | property_search, unit_details_inquiry |
| عايز شاليه شايف البحر تقسيط على 6 سنين | property_search | property_search, financing |
| المطبخ مفتوح؟ والريسبشن كام قطعة؟ | unit_details_inquiry | no_intent_above_threshold |
| فيه أوفر كام على الوحدة دي؟ | price_inquiry | negotiation |
| بدور على مطعم 70 متر وقعدة خارجية 25 متر | property_search | property_search, unit_details_inquiry |
| عندكم صيدلية للبيع في زايد الجديدة؟ | availability | property_search |
| عندكم حاجة في ميفيدا؟ | availability | availability, property_search |
| الاستلام؟ | unit_details_inquiry | no_intent_above_threshold |
| هبيع شقتي الأول وأجيلكم في يوليو الجاي نتفرج | timeline_postponement | timeline_postponement, sell_or_trade_in |
| كل مرة تقولي هبعت ومبتبعتش، ده استهتار | broker_complaint | follow_up, broker_complaint |

## Messages with a wrong slot

| Message | Expected | Read as |
|---|---|---|
| I'm after a furnished studio, 60 sqm max | finishing furnished, property_type studio, area_m2 60 | property_type studio, finishing furnished |
| Which floor is it on, and is there an elevator? | features elevator | - |
| التقسيط على كام سنة؟ | payment_type installments | - |
| Do you accept mortgage finance? | payment_type mortgage | - |
| Is it a good investment for resale later? | - | purpose invest |
| مش حابين نسكن في المنطقة دي | - | excluded location:المنطقة دي |
| المساحة صغيرة على اللي محتاجه | - | excluded area_m2:المساحة صغيرة |
| Not this area, please | - | excluded location:this area |
| الوحدة بتطل على الشارع وده مش هينفع | - | excluded features:street_front |
| بتاخدوا وحدات للإيجار؟ عندي مكتب فاضي | property_type office | - |
| How much commission do you take to sell my apartment? | property_type apartment | - |
| مش هقدر السبت، خليها الأحد | - | meeting_datetime 2026-12-27 |
| عايز فيلا دورين 220 متر في زايد بميزانية 11 مليون، 4 اوض و 3 حمامات وجنينة وبسين | property_type villa, area_m2 220, location loc_sheikh_zayed, total_price 11000000, bedrooms 4, levels 2, bathrooms 3, features garden, features pool | location loc_sheikh_zayed, property_type villa, total_price 11000000, bedrooms 4+, area_m2 220, features garden, features pool, levels 2, bathrooms 3 |
| معايا مقدم 3 والباقي قسط | down_payment 3000000, payment_type installments | down_payment 3000000 |
| ابعتلي صور الواجهة | features street_front | - |
| هبيع شقتي الأول وأجيلكم في يوليو الجاي نتفرج | property_type apartment, meeting_datetime * | meeting_datetime 2027-07-01 |
| الإيجار هيغطي القسط ولا لأ؟ | - | purpose invest |
