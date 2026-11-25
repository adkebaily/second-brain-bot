# Eval report

2026-11-25. 150 messages (`eval/dataset.jsonl`), real prompts and code, temperature 0. `make eval` reruns it.

| Model | Messages | Routing accuracy | Extraction micro-F1 | € per 1000 messages | p50 latency | p95 latency |
|---|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 150 | 149/150 (99%) | 0.995 | 1.05 | 5.68 s | 13.44 s |
| gemini-3.1-flash-lite | 150 | 149/150 (99%) | 0.995 | 0.79 | 2.66 s | 8.58 s |

Cost: paid-tier list prices (the bot runs on the free tier, so 0 € in practice). Latency and cost: router call + one extraction call per message (chat messages: router only).

## Routing by route

| | gemini-3.5-flash-lite | gemini-3.1-flash-lite |
|---|---|---|
| finance | 40/40 (100%) | 40/40 (100%) |
| task | 39/40 (98%) | 39/40 (98%) |
| note | 22/22 (100%) | 22/22 (100%) |
| braindump | 28/28 (100%) | 28/28 (100%) |
| chat | 20/20 (100%) | 20/20 (100%) |

## Routing by language

| | gemini-3.5-flash-lite | gemini-3.1-flash-lite |
|---|---|---|
| fr | 76/76 (100%) | 75/76 (99%) |
| dz | 33/34 (97%) | 34/34 (100%) |
| en | 37/37 (100%) | 37/37 (100%) |
| mix | 3/3 (100%) | 3/3 (100%) |

## Routing by style

| | gemini-3.5-flash-lite | gemini-3.1-flash-lite |
|---|---|---|
| plain | 121/122 (99%) | 122/122 (100%) |
| typo | 11/11 (100%) | 10/11 (91%) |
| voice | 17/17 (100%) | 17/17 (100%) |

## Extraction F1 per field

| Field | gemini-3.5-flash-lite (tp/fp/fn) | gemini-3.1-flash-lite (tp/fp/fn) |
|---|---|---|
| finance.kind | 1.000 (44/0/0) | 1.000 (44/0/0) |
| finance.amount | 1.000 (44/0/0) | 1.000 (44/0/0) |
| finance.date | 1.000 (44/0/0) | 1.000 (44/0/0) |
| finance.category | 1.000 (31/0/0) | 1.000 (31/0/0) |
| finance.account | 1.000 (26/0/0) | 1.000 (26/0/0) |
| finance.income_source | 1.000 (7/0/0) | 1.000 (7/0/0) |
| finance.from_account | 1.000 (6/0/0) | 1.000 (6/0/0) |
| finance.to_account | 1.000 (6/0/0) | 1.000 (6/0/0) |
| task.due_date | 1.000 (36/0/0) | 0.972 (35/1/1) |
| task.tag | 1.000 (31/0/0) | 1.000 (31/0/0) |
| task.priority | 0.974 (38/1/1) | 0.974 (38/1/1) |
| note.category | 1.000 (22/0/0) | 1.000 (22/0/0) |
| braindump.section | 0.964 (27/1/1) | 1.000 (28/0/0) |

## Misrouted by gemini-3.5-flash-lite

- t28 expected task, got chat: "nghsel hwayji lyoum"

## Misrouted by gemini-3.1-flash-lite

- t13 expected task, got note: "Lexamen de signal le 10 decembre"

## Which model and why

**gemini-3.1-flash-lite first, 3.5-flash-lite as the fallback** (the reverse of today's chain). Accuracy does not separate them: 149/150 each, different misses, and the 95% interval for 149/150 is about 96.3% to 99.9%. Cost and speed do: about 25% cheaper (0.79 vs 1.05 € per 1000 messages), and half the median latency in this run. Not applied: it changes the live bot, so it waits for approval.

## Read these numbers with care

- **Ceiling effect.** At 99% the dataset can't rank models. It is clean, single-item messages; mixed messages, photos and real transcription errors are not in it.
- **One author.** Messages and labels were written by the same LLM-assisted author before any run, in the style the prompts describe; 7 of 150 follow the structure of a real message and none is a real message. Expect lower numbers on real traffic. `brain.bot_log` (edits, undos) is the real-use measure.
- **Latency** is one evening on the free tier, both models at once, with internal retries included: worst calls took 69 s and 74 s. Compare p50 between models, not with other systems.
- Extraction gets the expected type, so an extraction score does not include routing mistakes. A field with no label is not scored; an invented value counts as a false positive.

## Follow-up for SB (does not block the gateway)

- `t29` "lazem nkhales le loyer qbel 1 décembre": both models mark rent as urgent. The prompt's urgent rule covers admin procedures, so rent is ambiguous: decide and say so in `prompts/task.md`.
- `t12` (3.1): "pour mardi" gives Monday, as if it were "avant mardi". `t13` (3.1): "Lexamen de signal le 10 decembre" becomes a note: a bare dated event has no rule in the router prompt.
- `t28` (3.5): Darija task "nghsel hwayji lyoum" read as chat. `b24` (3.5): a career thought filed under ideas.
