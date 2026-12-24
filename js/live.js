// Real answer counts. The key is public by design: it can only call three
// functions (see supabase/migrations). If they can't be reached, the game
// carries on with its estimates.
import { store, save } from './store.js';
import { key } from './engine.js';

const API = 'https://wfmqmevkwdufwmdfmklw.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_h-R4z2XqfuYZROCM8XQKFg_Bnl5yrWm';
const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);   // testing doesn't count as playing
const counts = new Map(), cache = new Map();
export const status = { reachable: null };

const call = (fn, body, more) => fetch(API + fn, {
  method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...more,
});

/** Fetches counts for these topics. Never throws. */
export async function load(topics, pool) {
  if (status.reachable === false) return;
  try {
    const res = await call('answer_counts', { p_topics: topics.map((t) => t.id), p_pool: pool }, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(res.status);
    const rows = await res.json();
    for (const t of topics) { counts.set(pool + t.id, { total: 0, answers: new Map() }); cache.delete(pool + t.id); }
    for (const r of rows) { const c = counts.get(pool + r.topic); c.total = r.total; c.answers.set(r.answer, r.n); }
    status.reachable = true;
  } catch { status.reachable = false; }
}

/** The topic re-ranked by what players said, as far as we know it now. */
export function live(topic, pool) {
  const id = pool + topic.id, c = counts.get(id);
  if (!c?.total) return topic;
  if (!cache.has(id)) cache.set(id, topic.withCounts(c.answers, c.total));
  return cache.get(id);
}

/** crypto.randomUUID only exists on https, so build one by hand. */
function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

function send(fn, body) {
  if (local || !store.share || status.reachable === false) return;
  if (!store.player) { store.player = uuid(); save(); }
  call(fn, { p_player: store.player, ...body }, { keepalive: true }).catch(() => {});
}

export const record = (topic, pool, name) => send('record_answer', { p_topic: topic.id, p_pool: pool, p_answer: key(name) });

/** Notes an answer we turned down, so good ones can be added to the lists. */
export function reject(topic, text) {
  const k = key(text);
  if (k.length < 2 || k.length > 40) return;
  if (topic.single && !new RegExp(topic.id.slice(2)).test(k)) return;   // broke the rule, so it's simply wrong
  send('record_reject', { p_topic: topic.id, p_answer: k });
}
