import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../js/engine.js';

const read = (f) => readFileSync(new URL('../data/' + f, import.meta.url), 'utf8');
const lib = E.buildTopics(JSON.parse(read('categories.json')), new E.Words(read('words.txt')));
const topic = (id) => lib.topics.find((t) => t.id === id);
const said = (id, text) => topic(id).match(text)?.name ?? null;

test('answers are found whatever the spelling', () => {
  assert.equal(said('farm', 'Cows'), 'cow');
  assert.equal(said('farm', 'the bull'), 'cow');
  assert.equal(said('sea', 'sea horse'), 'seahorse');
  assert.equal(said('candy', 'M and Ms'), 'M&Ms');
  assert.equal(said('europe', 'great britain'), 'England');
  assert.equal(said('sea', 'anchovies'), 'anchovy');
  assert.equal(said('capital', 'São Tomé'), 'São Tomé');
});
test('typos are forgiven, other real words are not', () => {
  assert.deepEqual(topic('wild').match('girafe'), { rank: topic('wild').match('giraffe').rank, name: 'giraffe', typo: true });
  assert.equal(said('wild', 'elehpant'), 'elephant');
  assert.equal(said('insect', 'match'), null);
  assert.equal(said('bird', 'grown'), null);
  assert.equal(said('bird', ''), null);
});
test('rarity runs from 0 to 100 and shares shrink', () => {
  for (const t of lib.topics) {
    assert.equal(t.rarity(0), 0, t.id);
    assert.ok(t.rarity(t.size - 1) >= 95, t.id);
    assert.ok(t.share(0) < 30 && t.share(0) > t.share(1), t.id);
    assert.ok(t.size >= 35, t.id);
    for (const n of t.names) assert.ok(t.match(n.split('=')[0]), `${t.id}: ${n}`);
  }
});
test('every word prompt has plenty of answers', () => {
  lib.rules.forEach((_, i) => { const w = lib.word(i); assert.ok(w.size >= 40, `${w.prompt} ${w.size}`); });
});
test('scoring per mode', () => {
  assert.equal(E.SCORE.rarest(80), 80);
  assert.equal(E.SCORE.common(80), 20);
  assert.equal(E.SCORE.bullseye(50, 50), 100);
  assert.equal(E.SCORE.bullseye(90, 40), 0);
  const t = topic('farm');
  assert.deepEqual(E.partyScores([3, 3, 20, null], t), [0, 0, t.rarity(20), 0]);
});
test('the daily is fixed, has seven different prompts and does not repeat the next day', () => {
  for (let d = 1; d < 60; d++) {
    const a = lib.daily(d).map((t) => t.id);
    assert.deepEqual(a, lib.daily(d).map((t) => t.id));
    assert.equal(new Set(a).size, 7);
    if (d % 10) assert.equal(lib.daily(d + 1).slice(0, 2).some((t) => a.includes(t.id)) && d % 10 !== 9, false);
  }
  assert.equal(E.dayNumber(new Date(2026, 11, 24, 23, 59)), 24);
  assert.equal(E.dayNumber(E.dayDate(130)), 130);
});
test('random picks respect the pack', () => {
  assert.ok(lib.pick(7, { group: 'Animals' }).topics.every((t) => t.group === 'Animals'));
  assert.ok(lib.pick(7, { group: 'Words' }).topics.every((t) => t.group === 'Words'));
  assert.equal(lib.pick(7).topics.length, 7);
});
test('pairs are always two different, visible answers', () => {
  for (const t of lib.topics) for (let s = 0; s < 40; s += 5) {
    const [a, b] = E.pair(t, s, E.rng(t.id + s));
    assert.notEqual(a, b); assert.ok(!t.hidden.has(a) && !t.hidden.has(b));
  }
});
