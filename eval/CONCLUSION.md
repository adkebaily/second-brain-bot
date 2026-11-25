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
