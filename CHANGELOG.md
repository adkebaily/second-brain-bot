# Changelog

## 2026-11-25: improve phase 5, evaluation
- Changed: `eval/dataset.jsonl` (150 labelled messages, 143 synthetic, 7 on the structure of a real one), `eval/run.py` / `make eval` (resumable, 13 calls/min per model), `evalEngine` takes one `model` with no fallback.
- Result: routing 149/150 for both models, extraction micro-F1 0.995 for both; 1.05 vs 0.79 € per 1000 messages; p50 5.68 vs 2.66 s (`eval/REPORT.md`).
- Verified: 560 calls through the live Test API, none failed; each answer came from the model asked; unknown model refused; scorer self-test.
- Not done: no other model than the bot's text chain was run (the vision models' free quota serves live receipts). Raw answers are git-ignored.
- Risk: ceiling effect and single author; see the report. The recommended model order is not applied.

## 2026-11-16: Habits check-in, English bot, evening-row fix

Deployed with `python3 build.py --deploy`. Workflow IDs unchanged: SB · Error `23rXq37CG4i0HTy6`, SB · Main `Jj8NTVp3B3ls1aE6`, SB · Scheduler `iZjS8ZeJDcNb1p7f`, SB · Test API `zLg2LV0dPRezPigs`. Backups made before the change: `backups/20261116-104315/` (git-ignored).

### Added
- `src/45_habits.js`: at 21:00, right after the task review, the bot sends **🔁 HABITS CHECK-IN**. Each habit gets `✅ <habit> 🔥 <streak>` plus `❌ Missed · ⏭ Skip`. A tap writes today's Habit Tracker row: Done ticks the checkbox; Missed unticks it; Skip unticks it and adds the habit to `Skipped`. The tap then edits only that habit's row. After the last habit it adds `Today: X/N habits done`. Habits never tapped are not written.
  - Habits = the checkbox properties of Habit Tracker, read live. Habits already ticked today show as a label.
  - Streak = consecutive done days up to yesterday (+ today once done). Skipped days don't count and don't break it. It looks back 120 days at most.
  - Today's row is reused, found by date, or created only if missing.
  - A habits failure is reported (SB · Error) but never resends the task review.
- Notion: `Skipped` (multi-select, one option per habit) on Habit Tracker.
- `config*.json`: `ds.habits` (Habit Tracker data source id).
- SB · Scheduler, **temporary**: `Run evening review now (temporary)` (Manual Trigger) → `Mark manual` (Set `manual=true`) → Prepare. It sends the evening review + habits without touching `sent_log`, so 21:00 still goes out. The Test API does the same with `{"sched": true, "manual": true}`. To remove it, delete the two nodes and the 2 `sched_conn` lines in `build.py`, then deploy.

### Changed
- **All bot text is English** and lives in **`src/01_strings.js`** (`STR`). That covers messages, buttons, notes, errors, `/help`, and the text the bot writes into Notion pages. Changing language = edit that one file. Not translated: Notion values and the French example inputs in `/help`.
- Gemini now writes what it *says* in English: chat replies, ❓ clarify questions, task priority reasons, 🔍 idea expansions (`prompts/chat.md`, `router.md`, `task.md`, `src/10_llm.js`). What it *saves* keeps your language (task names, notes, ideas, chat proposals, search keywords). Eval after the change: router 18/18, task 13/13.
- Dates `Mon 16/11` (24h, Europe/Paris), amounts `4.00 €`, `/month` month names in English.

### Fixed
- Evening task review: after one task was tapped, the next tap edited the wrong rows (stored row indices drifted after rows collapsed). Each button now carries its group's tokens (`data.sib`), and `replaceRows` finds rows by token. Buttons sent before this fall back to indices. Notion writes are unchanged.

### Callback format
Unchanged: `callback_data = "cb:<10-char token>"` (13 bytes). Action and data live in `brain.callbacks`, and each token is claimed atomically, so a second tap writes nothing. Habits use the action `hab` with `{date, page, habit, name, streak, total, state, sib}`. Tasks keep `done / mv / mvo / keep`. Routing is by stored action, so tasks and habits can't collide.
