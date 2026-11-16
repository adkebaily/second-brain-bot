// ===== Batch recap message + keyboard (one message per batch, edited in place) =====

const KIND_EMOJI = { expense: '🔴', income: '🟢', transfer: '🔁' };
const live = it => !['deleted', 'cancelled', 'undone'].includes(it.state);
const pendingFinance = b => b.payload.items.filter(i => i.type === 'finance' && i.state === 'pending');

function fieldTxt(it, field, text) {
  return it.uncertain?.includes(field) ? `<b>${text}?</b>` : text;
}

const PRIO = { High: '🔥', Medium: '🔸', Low: '▫️' };
const META = '      ';
// 10-cell bar for budgets: ▰▰▰▰▰▰▰▱▱▱
const bar = pct => '▰'.repeat(Math.min(10, Math.round(pct / 10))) + '▱'.repeat(10 - Math.min(10, Math.round(pct / 10)));

function itemLines(it, multi) {
  const d = it.data, out = [];
  const n = multi ? `${it.idx + 1}. ` : '';
  const title = t => (it.state === 'saved' && it.notion ? `<a href="${esc(it.notion.url)}">${t}</a>` : t);
  const strike = s => (live(it) ? s : `<s>${s}</s>`);
  if (it.state === 'needs_type') {
    out.push(`${n}❓ "${esc(clip(it.span, 80))}"`, META + STR.whatIsIt);
    return out;
  }
  if (it.type === 'finance') {
    const where = d.kind === 'transfer'
      ? `${d.from_account ? esc(d.from_account.name) : `<b>${STR.fromAcc}</b>`} → ${d.to_account ? esc(d.to_account.name) : `<b>${STR.toAcc}</b>`}`
      : (d.account ? fieldTxt(it, 'account', esc(d.account.name)) : `<b>${STR.account}</b>${d.card_last4 ? STR.card(d.card_last4) : ''}`);
    const cat = d.kind === 'expense' ? (d.category ? fieldTxt(it, 'category', esc(d.category.name)) : d.category_new ? STR.newCat(esc(d.category_new)) : `<b>${STR.category}</b>`)
      : d.kind === 'income' ? (d.income_source ? esc(d.income_source) : `<b>${STR.source}</b>`) : STR.transfer;
    const sure = it.confidence >= 0.8 && !it.uncertain?.length ? '' : ' ⚠️';
    out.push(strike(`${n}${KIND_EMOJI[d.kind]} ${title(`<b>${esc(d.title)}</b>`)}   <b>${fieldTxt(it, 'amount', eur(d.amount))}</b>${d.currency !== 'EUR' ? ' ' + esc(d.currency) : ''}${sure}`));
    out.push(strike(`${META}🏷 ${cat}  ·  💳 ${where}  ·  📅 ${fieldTxt(it, 'date', fmtDay(d.date))}`));
    for (const l of d.lines.slice(0, 8)) out.push(`${META}   ‣ ${esc(clip(l.name, 40))}  ${eur(l.price)}`);
    if (d.lines.length > 8) out.push(`${META}   ‣ ${STR.moreLines(d.lines.length - 8)}`);
  } else if (it.type === 'task') {
    out.push(strike(`${n}☑️ ${title(`<b>${esc(d.name)}</b>`)}`));
    const meta = [`📅 ${d.due_date ? fmtDay(d.due_date) : STR.noDate}`, `${PRIO[d.priority] || ''} ${d.priority}`];
    if (d.tags.length) meta.push(`🏷 ${esc(d.tags.join(', '))}`);
    if (d.goal) meta.push(`🎯 ${esc(clip(d.goal.title, 40))}`);
    out.push(strike(META + meta.join('  ·  ')));
    if (d.priority_reason && live(it)) out.push(`${META}<i>${esc(d.priority_reason)}</i>`);
  } else if (it.type === 'note') {
    out.push(strike(`${n}📝 ${title(`<b>${esc(d.name)}</b>`)}`), strike(`${META}📂 ${esc(d.category?.name || '?')}`));
    if (d.suggested_tasks.length && !d.tasks_created && live(it)) for (const t of d.suggested_tasks) out.push(`${META}☐ ${esc(t)}`);
  } else if (it.type === 'braindump') {
    out.push(strike(`${n}💭 ${title(`<i>"${esc(d.line)}"</i>`)}`), strike(`${META}${SB.SECTIONS[d.section]}`));
    if (d.expanded) out.push(`${META}🔍 ${esc(d.expanded)}`);
  }
  if (d.moved && live(it)) out.push(`${META}📚 → <a href="${esc(d.moved.url)}">Learning Library</a> : ${esc(d.moved.name)}`);
  if (it.state === 'failed') out.push(META + STR.notionDown);
  if (it.state === 'undone') out.push(META + STR.undone);
  for (const e of it.errors || []) if (live(it)) out.push(`${META}❌ ${esc(e)}`);
  for (const w of it.warnings || []) if (live(it)) out.push(`${META}⚠️ ${esc(w)}`);
  return out;
}

function renderBatch(ctx, b, L) {
  const p = b.payload, items = p.items, pid = b.id;
  const fin = pendingFinance(b);
  const lines = [];
  if (b.status === 'open' && fin.length) lines.push(STR.hConfirm, STR.hConfirmSub);
  else if (b.status === 'cancelled') lines.push(STR.hCancelled);
  else if (b.status === 'expired') lines.push(STR.hExpired, STR.hExpiredSub);
  else if (b.status === 'undone') lines.push(STR.hUndone, STR.hUndoneSub);
  else if (b.status === 'retrying') lines.push(STR.hRetrying, STR.hRetryingSub);
  else lines.push(STR.hSaved);
  if (p.source?.transcript) lines.push('', `🎙 <i>${esc(clip(p.source.transcript, 300))}</i>`);
  for (const it of items) lines.push('', ...itemLines(it, items.length > 1));
  if (p.budget_lines?.length) lines.push('', '━━━━━━━━━━━━', STR.monthBudgets, ...p.budget_lines);
  if (p.note) lines.push('', p.note);

  const kb = [];
  if (['cancelled', 'expired', 'undone'].includes(b.status)) return { text: lines.join('\n'), kb };

  const nt = items.find(i => i.state === 'needs_type');
  if (nt) kb.push(['finance', 'task', 'note', 'braindump'].map(v => btn(ctx, STR.bType[v], 'type', { idx: nt.idx, type: v }, pid)));
  if (p.photo_ask) kb.push(['receipt', 'note', 'ignore'].map(v => btn(ctx, STR.bPhoto[v], 'photo', { kind: v }, pid)));

  if (b.status === 'open' && fin.length) {
    const missing = fin.find(i => needsAccount(i.data));
    if (missing && L) {
      const field = needsAccount(missing.data);
      kb.push([{ text: STR.accFor(field, missing.idx + 1), callback_data: 'noop' }]);
      const accBtns = L.accounts.map(a => btn(ctx, a.name, 'acct', { idx: missing.idx, field, id: a.id, name: a.name, card: missing.data.card_last4 }, pid));
      for (let i = 0; i < accBtns.length; i += 3) kb.push(accBtns.slice(i, i + 3));
    }
    const blocked = fin.some(i => i.errors?.length || needsAccount(i.data));
    kb.push([
      ...(blocked ? [] : [btn(ctx, STR.bSaveAll, 'save', {}, pid)]),
      btn(ctx, STR.bEdit, 'edit', {}, pid, true), btn(ctx, STR.bCancel, 'cancel', {}, pid)]);
    if (fin.length > 1) kb.push(fin.map(i => btn(ctx, `🗑 ${i.idx + 1}`, 'del', { idx: i.idx }, pid)));
  }
  const saved = items.filter(i => i.state === 'saved');
  for (const it of saved) {
    if (it.type === 'task' && it.data.goal_suggestion && !it.data.goal) kb.push([btn(ctx, `🎯 ${it.idx + 1} → ${clip(it.data.goal_suggestion.title, 40)}`, 'goal', { idx: it.idx }, pid)]);
    if (it.type === 'note' && it.data.suggested_tasks.length && !it.data.tasks_created) kb.push([btn(ctx, STR.bMkTasks(it.data.suggested_tasks.length), 'mktasks', { idx: it.idx }, pid)]);
    if (it.data.learning && !it.data.moved) kb.push([btn(ctx, `📚 ${it.idx + 1} → Learning Library`, 'tolearn', { idx: it.idx }, pid)]);
    if (it.type === 'braindump' && !it.data.expanded && !it.data.moved) kb.push([btn(ctx, STR.bExpand(it.idx + 1), 'expand', { idx: it.idx }, pid)]);
  }
  if (saved.length || items.some(i => i.state === 'failed')) {
    const row = [];
    if (!(b.status === 'open' && fin.length)) row.push(btn(ctx, STR.bEdit, 'edit', {}, pid, true));
    if (saved.length) row.push(btn(ctx, STR.bUndo, 'undo', {}, pid));
    kb.push(row);
  }
  return { text: lines.join('\n'), kb };
}

const HELP_TEXT = STR.HELP;
