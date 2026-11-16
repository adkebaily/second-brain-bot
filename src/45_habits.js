// ===== Evening habits check-in =====
// Notion "Habit Tracker": one row per day (Date), one checkbox per habit, plus a `Skipped` multi-select
// holding the names of the habits skipped that day (a rest day: neither counts nor breaks the streak).
// Habits = the checkbox properties, read live, so a habit added in Notion shows up without a deploy.
const SKIPPED = 'Skipped';
const habitNames = ds => Object.entries(ds.properties).filter(([, v]) => v.type === 'checkbox').map(([k]) => k);
const skippedOf = row => (row?.properties[SKIPPED]?.multi_select || []).map(o => o.name);
const habitState = (row, h) => (!row ? null : row.properties[h]?.checkbox ? 'done' : skippedOf(row).includes(h) ? 'skip' : null);

// Days in a row with the habit done, walking back from `from`; skipped days are passed over.
function habitStreak(byDate, h, from) {
  let n = 0;
  for (let d = from; byDate[d]; d = addDays(d, -1)) {
    const s = habitState(byDate[d], h);
    if (s === 'done') n++; else if (s !== 'skip') break;
  }
  return n;
}

// Once no button is left: one summary row.
function withHabitSummary(kb, total) {
  if (kb.flat().some(x => String(x.callback_data).startsWith('cb:'))) return kb;
  const done = kb.filter(r => r[0].text.startsWith(STR.hMark.done)).length;
  return [...kb, [{ text: STR.habitsSummary(done, total), callback_data: 'noop' }]];
}

// Same layout as the evening tasks: "✅ name 🔥 n" row, then the other choices.
// Habits already answered in Notion today show as a plain label.
function habitKb(ctx, names, byDate, t) {
  const kb = [], row = byDate[t];
  for (const h of names) {
    const name = clip(h, 45), streak = habitStreak(byDate, h, addDays(t, -1)), st = habitState(row, h);
    if (st) { kb.push([{ text: `${STR.hMark[st]} ${name}${STR.streak(st === 'done' ? streak + 1 : streak)}`, callback_data: 'noop' }]); continue; }
    const from = ctx.callbacks.length, d = { date: t, page: row?.id || null, habit: h, name, streak, total: names.length };
    kb.push([btn(ctx, `${STR.hMark.done} ${name}${STR.streak(streak)}`, 'hab', { ...d, state: 'done' })]);
    kb.push([btn(ctx, STR.hMissed, 'hab', { ...d, state: 'missed' }), btn(ctx, STR.hSkip, 'hab', { ...d, state: 'skip' })]);
    linkSiblings(ctx, from);
  }
  return withHabitSummary(kb, names.length);
}

async function habitsBrief(ctx) {
  const t = today(ctx);
  // shortcut: streaks look back 120 days at most; widen the window if a streak ever gets that long
  const [ds, rows] = await Promise.all([N(ctx, 'GET', `/data_sources/${SB.DS.habits}`),
    nQuery(ctx, SB.DS.habits, { filter: { and: [{ property: 'Date', date: { on_or_after: addDays(t, -120) } }, { property: 'Date', date: { on_or_before: t } }] } }, 200)]);
  const byDate = {};
  for (const r of rows) { const d = r.properties.Date?.date?.start?.slice(0, 10); if (d && !byDate[d]) byDate[d] = r; }
  const names = habitNames(ds);
  if (!names.length) return null;
  return tgSend(ctx, [STR.habitsTitle, STR.habitsSub, '', STR.habitsLegend, STR.nothingChanges].join('\n'), habitKb(ctx, names, byDate, t));
}

// The day's row: the one seen when the check-in was sent, else found by date, else created (never a 2nd row).
async function habitRow(ctx, date, pageId) {
  if (pageId) return N(ctx, 'GET', `/pages/${pageId}`);
  const [hit] = await nQuery(ctx, SB.DS.habits, { filter: { property: 'Date', date: { equals: date } } }, 1);
  // shortcut: two taps in the same second on a day with no row could each create one; rows are pre-made until 2027-02
  return hit || N(ctx, 'POST', '/pages', { parent: { type: 'data_source_id', data_source_id: SB.DS.habits }, properties: { Date: { date: { start: date } } } });
}

async function habitTap(ctx, cq, d) {
  ctx.stage = 'habit ' + d.state;
  const row = await habitRow(ctx, d.date, d.page);
  const skipped = skippedOf(row).filter(n => n !== d.habit).concat(d.state === 'skip' ? [d.habit] : []);
  await N(ctx, 'PATCH', `/pages/${row.id}`, { properties: { [d.habit]: { checkbox: d.state === 'done' }, [SKIPPED]: { multi_select: skipped.map(name => ({ name })) } } });
  const streak = d.state === 'done' ? d.streak + 1 : d.state === 'skip' ? d.streak : 0;
  const kb = withHabitSummary(replaceRows(cq.message.reply_markup, [], clip(`${STR.hMark[d.state]} ${d.name}${STR.streak(streak)}`, 60), d.sib), d.total);
  return T(ctx, 'editMessageReplyMarkup', { chat_id: SB.CHAT_ID, message_id: cq.message.message_id, reply_markup: { inline_keyboard: kb } });
}
