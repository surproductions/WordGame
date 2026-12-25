// Everything saved lives in this browser only.
const KEY = 'black-sheep';
const blank = { seconds: 25, sound: true, share: true, player: null, group: 'Everything', best: {}, plays: {}, recent: [], finds: [], outbox: [], days: {}, names: ['', ''] };
const data = structuredClone(blank);
const kind = (v) => Array.isArray(v) ? 'array' : v === null ? 'string' : typeof v;      // player is the only null
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') ?? {};
    for (const k in blank) if (k in saved && kind(saved[k]) === kind(blank[k]) && (saved[k] !== null || blank[k] === null)) data[k] = saved[k];   // skip anything damaged
  } catch { /* private mode: play on without saving */ }
}
read();
addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) read(); });   // another tab saved: don't overwrite it later with old data

export const store = data;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* same */ } }

/** Records a finished game and says whether it is a new best. */
export function finish(mode, score) {
  data.plays[mode] = (data.plays[mode] || 0) + 1;
  const record = score > 0 && score > (data.best[mode] ?? 0);
  if (record) data.best[mode] = score;
  save();
  return record;
}
export function remember(ids) { data.recent = [...ids, ...data.recent.filter((r) => !ids.includes(r))].slice(0, 40); save(); }
export function find(name, prompt) {
  if (data.finds.some((f) => f.name === name)) return;
  data.finds.unshift({ name, prompt }); data.finds.length = Math.min(data.finds.length, 200); save();
}
/** Dailies finished on the day itself, counted back from today or yesterday. */
export function streak(today) {
  const ok = (d) => data.days[d]?.done && data.days[d].onTime;
  let d = ok(today) ? today : today - 1, n = 0;
  while (ok(d)) { n++; d--; }
  return n;
}
