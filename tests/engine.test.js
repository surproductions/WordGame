import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
  assert.equal(said('bird', 'tui'), 'tūī');
});
test('typos are forgiven, other real words are not', () => {
  assert.deepEqual(topic('wild').match('girafe'), { rank: topic('wild').match('giraffe').rank, name: 'giraffe', typo: true, kind: false });
  assert.equal(said('wild', 'elehpant'), 'elephant');
  assert.equal(said('insect', 'match'), null);
  assert.equal(said('bird', 'grown'), null);
  assert.equal(said('bird', ''), null);
});
test('small words, endings and word order do not matter', () => {
  for (const text of ['Brushing my teeth', 'brush your teeth', 'brush teeth']) assert.equal(said('trait', text), 'brush teeth', text);
  for (const text of ['turn the lights off', 'turning off the lights']) assert.equal(said('trait', text), 'turn off lights', text);
  assert.equal(said('shakespeare', 'Henry the Fifth'), 'Henry V');
  assert.equal(said('clothes', 'grey scarves'), 'scarf');
  assert.equal(said('bird', 'emus'), 'emu');
  assert.equal(said('job', 'constructor'), said('job', 'constructors'));
});
test('a particular kind counts as the thing itself, but names stay apart', () => {
  assert.equal(topic('pizza').match('red onions').kind, true);
  assert.equal(said('pizza', 'red onions'), 'onion');
  assert.equal(said('breakfast', 'eggs and bacon'), 'eggs');
  assert.equal(said('cheese', 'cheddar cheese'), 'cheddar');
  assert.equal(said('carbrand', 'Ford Mustang'), 'Ford');
  assert.equal(said('president', 'Hillary Clinton'), null);
  assert.equal(said('trait', 'make lunch') === 'make the bed', false);
});
test('a typo made of real words has to line up', () => {
  assert.equal(said('videogame', 'Mario Cart'), 'Mario Kart');
  assert.equal(said('veg', 'black hole'), null);
  assert.equal(said('bird', 'big bird'), null);
});
test('rarity runs from 0 to 100 and shares shrink', () => {
  for (const t of lib.topics) {
    assert.equal(t.rarity(0), 0, t.id);
    assert.equal(t.rarity(t.size - 1), 99, t.id);
    assert.ok(t.share(0) < 30 && t.share(0) > t.share(1), t.id);
    assert.ok(t.size >= 35, t.id);
    for (const n of t.names) assert.ok(t.at(E.key(n.split('=')[0])) !== undefined, `${t.id}: ${n}`);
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
test('a rare answer stays rare when one or two people say it', () => {
  for (const id of ['bird', 'cheese', 'shape', 'farm']) {
    const t = topic(id), r = t.size - 1, k = E.key(t.name(r));
    const after = (n) => { const l = t.withCounts(new Map([[k, n]]), n); return l.rarity(l.at(k)); };
    assert.ok(after(1) >= 95, `${id}: one vote gives ${after(1)}`);
    assert.ok(after(2) >= 74 && after(1) > after(5) && after(5) > after(50), `${id}: ${[1, 2, 5, 50].map(after)}`);
  }
});
test('real answers take over from the estimate', () => {
  const t = topic('farm'), goat = t.match('goat').rank;
  const few = t.withCounts(new Map([['guineafowl', 1]]), 1);
  assert.ok(few.rarity(few.match('guinea fowl').rank) >= t.rarity(t.match('guinea fowl').rank) - 6, 'one vote barely matters');
  const many = t.withCounts(new Map([['goat', 900], ['cow', 100], ['notananimal', 5]]), 1005);
  assert.ok(goat > 0);
  assert.equal(many.name(0), 'goat');
  assert.equal(many.match('goats').rank, 0);
  assert.equal(many.match('bull').name, 'cow');
  assert.ok(many.share(0) > 70 && many.share(0) < 80);
  assert.equal(many.votes, 1005);
  const body = topic('body'), moved = body.withCounts(new Map([['shin', 500]]), 500);
  assert.deepEqual([...moved.hidden].map((r) => moved.name(r)).sort(), [...body.hidden].map((r) => body.name(r)).sort());
});
test('the database knows every topic', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url), sql = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('');
  for (const t of [...lib.topics, ...lib.rules.map((_, i) => lib.word(i))]) assert.ok(sql.includes(`('${t.id}')`), t.id);
});
test('levels run from Flock Favourite to Golden Fleece', () => {
  assert.equal(E.level(0).name, 'Flock Favourite');
  assert.equal(E.level(99).name, 'Black Sheep');
  assert.equal(E.level(100).name, 'Golden Fleece');
  for (const t of lib.topics) {
    const reached = new Set(Array.from({ length: t.size }, (_, r) => E.level(t.rarity(r)).id));
    assert.equal(reached.size, 11, `${t.id} reaches ${[...reached]}`);
    const gold = t.golden(24);
    assert.deepEqual(gold, t.golden(24));
    assert.equal(new Set(gold).size, 3);
    for (const g of gold) assert.ok(t.match(g).rank < t.head);
  }
});

test('every answer is listed once, under its level, and shares add up to 100%', () => {
  for (const t of [...lib.topics, lib.word(0)]) {
    const gold = t.golden(3), rows = t.byLevel(gold), all = rows.flatMap((r) => r.ranks);
    assert.equal(all.length, t.size - t.hidden.size, t.id);
    assert.equal(new Set(all).size, all.length);
    assert.deepEqual(rows[0].ranks.map((r) => t.name(r)).sort(), [...gold].sort());
    let sum = 0; for (let i = 0; i < t.size; i++) sum += t.share(i);
    assert.ok(Math.abs(sum - 100) < 1e-6, `${t.id} ${sum}`);
  }
  assert.deepEqual([14.2, 3.21, 0.054, 0.001].map(E.percent), ['14%', '3.2%', '0.05%', 'under 0.01%']);
});

test('no prompt comes up two days running', () => {
  for (let d = 1; d < 400; d++) {
    const today = new Set(lib.daily(d).map((t) => t.id));
    for (const t of lib.daily(d + 1)) assert.ok(!today.has(t.id), `day ${d + 1} repeats ${t.id}`);
  }
});
test('close calls go to the likelier word', () => {
  for (const [id, typed, meant] of [['africa', 'malwi', 'Malawi'], ['wild', 'beavr', 'beaver'], ['city', 'akansas', 'Arkansas'], ['veg', 'brocoli', 'broccoli'], ['breakfast', 'arepa', 'arepa']])
    assert.equal(topic(id).match(typed)?.name, meant);
  assert.equal(topic('bird').match('peasant'), null);
});
test('adding prompts leaves the dailies already played alone', () => {
  const ids = (d) => lib.daily(d).map((t) => t.id).join(' ');
  assert.equal(ids(1), 'breakfast vehicle w:art clothes flower w:^.{4}y$ disney');
  assert.equal(ids(24), 'shape round w:o$ fear superhero w:tion$ breakfast');
  assert.equal(ids(26), 'kitchen beach w:^v drink candy w:ful$ pocket');
  assert.ok(new Set(Array.from({ length: 18 }, (_, i) => lib.daily(36 + i)).flat().map((t) => t.id)).size > 120, 'every prompt gets its turn');
});
test('every pack has enough prompts for two games without a repeat', () => {
  for (const g of lib.groups) assert.ok((g === 'Words' ? lib.rules : lib.topics.filter((t) => t.group === g)).length >= 14, g);
});
test('the same place or dish under a longer name is one answer', () => {
  for (const [id, a, b] of [['river', 'River Thames', 'thames'], ['river', 'Amazon River', 'amazon'], ['soup', 'chicken soup', 'chicken'], ['soup', 'cream of tomato soup', 'tomato'], ['cat', 'Persian cat', 'persian'], ['language', 'Mandarin Chinese', 'chinese'],
    ['fastfood', 'maccies', "McDonald's"], ['film', 'et', 'E.T.'], ['band', 'acdc', 'AC/DC'], ['hobby', 'soccer', 'football'], ['island', 'Isle of Skye', 'skye']]) {
    assert.ok(said(id, a), `${id}: ${a}`); assert.equal(said(id, a), said(id, b), `${id}: ${a}`);
  }
  for (const [id, no] of [['flying', 'penguin'], ['fish', 'whale'], ['asia', 'France'], ['pasta', 'rice']]) assert.equal(said(id, no), null, `${id}: ${no}`);
});
