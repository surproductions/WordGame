// Rules, matching and scoring. No DOM in here, so it runs in Node for the tests.

import { key, distance, Finder } from './match.js';
export { key, distance };

/* ---------- words ---------- */

export class Words {
  constructor(text) {
    const lines = text.trim().split('\n');
    const [used, ...cheeky] = lines[0].split(' ');
    this.used = +used;                // how many have a measurable frequency
    this.cheeky = new Set(cheeky);    // playable, but never put on screen as an example
    this.list = lines.slice(1);
    this.rank = new Map(this.list.map((w, i) => [w, i]));
  }
  has(w) { return this.rank.has(w); }
  /** A word most people know, so it was probably meant and not a slip. */
  known(w) { return this.rank.get(w) < 40000; }
  /** 0 for an everyday word, 100 for one hardly anybody writes. */
  rarity(w) {
    const r = this.rank.get(w);
    return clamp(Math.round(100 * Math.log((r + 1) / 60) / Math.log(60000 / 60)));
  }
}

// Playable, but never put on screen as an example.
const COARSE = /whor|slut|rapi(s|n)|rape[dr]?$|negr|nazi|bitch|fag|nigg|cunt|shit|fuck|dyke|tard|porn|penis|vagin|sex/;

// Dailies before this day were dealt from the first 54 topics. They stay as they were played.
const MORE_FROM = 27, FIRST_TOPICS = 54;

const RULES = [
  ['Name a word that starts with “qu”', /^qu/],
  ['Name a word that starts with “kn”', /^kn/],
  ['Name a word that starts with “un”', /^un/],
  ['Name a word that starts with “str”', /^str/],
  ['Name a word that starts with Z', /^z/],
  ['Name a word that starts with Y', /^y/],
  ['Name a word that starts with V', /^v/],
  ['Name a word that starts with “sc”', /^sc/],
  ['Name a word that starts with “ph”', /^ph/],
  ['Name a word that ends in “tion”', /tion$/],
  ['Name a word that ends in “ful”', /ful$/],
  ['Name a word that ends in “ock”', /ock$/],
  ['Name a word that ends in “ight”', /ight$/],
  ['Name a word that ends in “ism”', /ism$/],
  ['Name a word that ends in “ology”', /ology$/],
  ['Name a word that ends in “ump”', /ump$/],
  ['Name a word that ends in O', /o$/],
  ['Name a word that ends in “ish”', /ish$/],
  ['Name a word that ends in “ous”', /ous$/],
  ['Name a word that contains an X', /x/],
  ['Name a word with a double Z in it', /zz/],
  ['Name a word with a double O in it', /oo/],
  ['Name a word with a double M in it', /mm/],
  ['Name a word that contains “ear”', /ear/],
  ['Name a word that contains “art”', /art/],
  ['Name a word with “cat” hidden in it', /cat/],
  ['Name a word with “ant” hidden in it', /ant/],
  ['Name a word with “ram” hidden in it', /ram/],
  ['Name a five-letter word ending in Y', /^.{4}y$/],
  ['Name a five-letter word starting with B', /^b.{4}$/],
  ['Name a three-letter word', /^.{3}$/],
  ['Name a word with ten letters or more', /^.{10,}$/],
  ['Name a word without A, E, I, O or U', /^[^aeiou]+$/],
  ['Name a word whose only vowel is E, used twice or more', /^[^aiou]*e[^aiou]*e[^aiou]*$/],
  ['Name a word with three vowels in a row', /[aeiou]{3}/],
  ['Name a word that starts and ends with the same letter', /^(.).*\1$/],
];

/* ---------- topics ---------- */

const clamp = (n) => Math.max(0, Math.min(100, n));

/** One prompt plus everything needed to judge an answer to it. */
export class Topic {
  constructor({ id, group, prompt, names, hidden = [], depth, head, dictionary, single, finder, moved }) {
    Object.assign(this, { id, group, prompt, names, depth, head, dictionary, single, moved });
    this.hidden = new Set(hidden);
    this.finder = finder ?? new Finder(this);
    // Shares follow a long-tailed curve: a few answers take most of the flock.
    this.weight = 0;
    for (let i = 0; i < names.length; i++) this.weight += curve(i);
  }
  get size() { return this.names.length; }
  name(rank) { return this.names[rank].split('=')[0]; }

  /** The answer somebody means, or null. See match.js for what's forgiven. */
  match(text) {
    const found = this.finder.find(text);
    if (!found) return null;
    const rank = this.place(found.rank);
    return { typo: false, kind: false, ...found, rank, name: this.name(rank) };
  }
  /** Where an exact spelling, as given by key(), stands. */
  at(k) { return this.place(this.finder.index.get(k)); }
  /** The finder knows the original order; real answers may have moved things since. */
  place(rank) { return this.moved && rank !== undefined ? this.moved[rank] : rank; }

  /** 0 is the first thing everyone says, 99 is all alone. 100 is kept for the Golden Fleece. */
  rarity(rank) { return Math.min(99, clamp(Math.round(100 * Math.log(rank + 1) / Math.log(this.depth + 1)))); }

  /**
   * The three Golden Fleece answers for a game. They're picked for being
   * satisfying to land on: off the beaten track, but known to plenty of people.
   */
  golden(seed) {
    const [from, to] = this.single ? [this.depth * 0.12, this.depth * 0.5] : [this.head * 0.45, this.head];
    const pool = [];
    for (let i = Math.floor(from); i < to; i++) if (!this.hidden.has(i)) pool.push(i);
    return shuffle(pool, rng(`gold-${this.id}-${seed}`)).slice(0, 3).map((i) => this.name(i));
  }

  /** A Bullseye target from 20 to 85, always one that some answer hits exactly. */
  target(r) {
    const spots = new Set();
    for (let i = 0; i < this.size && this.rarity(i) <= 85; i++) if (!this.hidden.has(i) && this.rarity(i) >= 20) spots.add(this.rarity(i));
    const aim = 20 + r * 65;
    return [...spots].reduce((a, b) => Math.abs(b - aim) < Math.abs(a - aim) ? b : a);
  }

  /** Estimated percentage of people who would say it. */
  share(rank) { return this.shares ? this.shares[rank] : 100 * curve(rank) / this.weight; }

  /**
   * The same topic re-ranked by real answers. Our estimate counts as PRIOR
   * imaginary players, so it fades as real ones arrive. One or two people saying
   * something rare could be chance, so small counts are played down.
   */
  withCounts(counts, total) {
    const mass = this.names.map((_, i) => PRIOR * curve(i) / this.weight);
    for (const [answer, n] of counts) {
      const i = this.at(answer);
      if (i !== undefined) mass[i] += n * n / (n + 30);
    }
    const all = mass.reduce((a, b) => a + b, 0);
    const order = [...mass.keys()].sort((a, b) => mass[b] - mass[a] || a - b);
    const moved = [];
    order.forEach((from, to) => { moved[from] = to; });
    const t = new Topic({ ...this, moved, names: order.map((i) => this.names[i]), hidden: order.flatMap((i, r) => this.hidden.has(i) ? [r] : []) });
    t.votes = total;
    t.shares = order.map((i) => 100 * mass[i] / all);
    return t;
  }

  top(n) {
    const out = [];
    for (let i = 0; i < this.size && out.length < n; i++) if (!this.hidden.has(i)) out.push(i);
    return out;
  }

  /** Every answer sorted into its rarity level, best level first and best-known answer first. */
  byLevel(gold = []) {
    const found = new Map(LEVELS.map((l) => [l, []]));
    for (let i = 0; i < this.size; i++) if (!this.hidden.has(i)) found.get(level(gold.includes(this.name(i)) ? 100 : this.rarity(i))).push(i);
    return [...found].filter(([, ranks]) => ranks.length).map(([l, ranks]) => ({ level: l, ranks }));
  }

  /** A few good answers from the given stretch of the rarity scale. */
  examples(lo, hi, n, rand, skip = -1) {
    const pool = [];
    for (let i = 0; i < Math.min(this.size, this.depth * 1.5) && this.rarity(i) <= hi; i++)
      if (i !== skip && !this.hidden.has(i) && this.rarity(i) >= lo) pool.push(i);
    return shuffle(pool, rand).slice(0, n).sort((a, b) => a - b);
  }
}
const PRIOR = 200;
const curve = (i) => (i + 1.7) ** -1.15;

export function buildTopics(categories, words) {
  const topics = categories.map((c) => new Topic({
    ...c, names: c.answers, dictionary: words, depth: Math.max(20, Math.min(c.answers.length - 1, 400)),
  }));
  const rules = RULES.map(([prompt, re]) => () => {
    const names = words.list.filter((w) => re.test(w));
    return new Topic({ id: 'w:' + re.source, group: 'Words', prompt, names, single: true,
      hidden: names.flatMap((w, r) => words.cheeky.has(w) || COARSE.test(w) ? [r] : []),
      depth: Math.round(Math.max(Math.min(names.length - 1, 100), Math.min(names.length * 0.2, 5000))) });
  });
  return new Library(topics, rules, words);
}

export class Library {
  constructor(topics, rules, words) {
    this.topics = topics; this.rules = rules; this.words = words; this.made = new Map();
    this.groups = [...new Set(topics.map((t) => t.group)), 'Words'];
  }
  word(i) {                                // built on demand, each scans the dictionary
    if (!this.made.has(i)) this.made.set(i, this.rules[i]());
    return this.made.get(i);
  }

  /** The same seven prompts for everybody on a given day; five topics, two word prompts. */
  daily(day) {
    const deal = (count, per, salt) => {                 // topics.length may only grow by appending, with a new date above
      const out = [], perDeck = Math.floor(count / per), deck = Math.floor(day / perDeck);
      const cards = (n) => shuffle([...Array(count).keys()], rng(`${salt}-${n}`)), order = cards(deck);
      if (deck) {                          // a new deck can't open with yesterday's prompts
        const last = cards(deck - 1).slice((perDeck - 1) * per, perDeck * per);
        for (let i = 0, j = per; i < per; i++) if (last.includes(order[i])) { while (last.includes(order[j])) j++; [order[i], order[j]] = [order[j], order[i]]; j++; }
      }
      for (let i = 0; i < per; i++) out.push(order[(day % perDeck) * per + i]);
      return out;
    };
    const t = deal(day < MORE_FROM ? FIRST_TOPICS : this.topics.length, 5, day < MORE_FROM ? 'topics' : 'all953').map((i) => this.topics[i]);
    const w = deal(this.rules.length, 2, 'words').map((i) => this.word(i));
    return [t[0], t[1], w[0], t[2], t[3], w[1], t[4]];
  }

  /** Random prompts, avoiding ids in `recent` where possible. */
  pick(n, { group = 'Everything', recent = [], rand = Math.random, words = true } = {}) {
    let pool = [];
    if (group !== 'Words') pool = this.topics.filter((t) => group === 'Everything' || t.group === group).map((t) => ({ id: t.id, get: () => t }));
    let ruled = this.rules.map((_, i) => ({ id: 'r' + i, get: () => this.word(i) }));
    const fresh = (list) => { const s = shuffle(list, rand); return [...s.filter((x) => !recent.includes(x.id)), ...s.filter((x) => recent.includes(x.id))]; };
    let chosen;
    if (group === 'Words') chosen = fresh(ruled).slice(0, n);
    else {
      const extra = words && group === 'Everything' ? Math.floor(n / 4) : 0;
      chosen = fresh(pool).slice(0, n - extra);
      chosen = shuffle([...chosen, ...fresh(ruled).slice(0, extra)], rand);
    }
    return { ids: chosen.map((c) => c.id), topics: chosen.map((c) => c.get()) };
  }
}

/* ---------- scoring ---------- */

/** Rarity levels, best first. `at` is the lowest rarity that reaches the level. */
export const LEVELS = [
  { id: 'gold', name: 'Golden Fleece', at: 100, square: '🌟', about: 'One of three hidden answers per prompt' },
  { id: 'black', name: 'Black Sheep', at: 95, square: '⬛', about: 'Hardly anyone would say it' },
  { id: 'wanderer', name: 'Lone Wanderer', at: 89, square: '🟪', about: 'Out on the hills by yourself' },
  { id: 'stray', name: 'Stray', at: 82, square: '🟣', about: 'Wandered well away from the flock' },
  { id: 'beyond', name: 'Over the Fence', at: 74, square: '🟦', about: 'Somewhere most people never look' },
  { id: 'rare', name: 'Rare', at: 66, square: '🔵', about: 'A good, unusual answer' },
  { id: 'unusual', name: 'Unusual', at: 58, square: '🟩', about: 'A few others thought of it' },
  { id: 'uncommon', name: 'Uncommon', at: 48, square: '🟢', about: 'Not the first thing most people say' },
  { id: 'familiar', name: 'Familiar', at: 38, square: '🟨', about: 'Plenty of others said it' },
  { id: 'known', name: 'Well Known', at: 28, square: '🟡', about: 'It comes to mind quickly' },
  { id: 'common', name: 'Common', at: 15, square: '🟧', about: 'One of the usual answers' },
  { id: 'flock', name: 'Flock Favourite', at: 0, square: '⬜', about: 'What everybody says' },
];
export const BLACK = 95;
/** 14%, 3.2%, 0.05%: enough digits to tell rare answers apart. */
export const percent = (share) => share >= 9.95 ? `${Math.round(share)}%` : share >= 0.995 ? `${share.toFixed(1)}%` : share >= 0.01 ? `${share.toFixed(2)}%` : 'under 0.01%';
export const level = (rarity) => LEVELS.find((l) => rarity >= l.at);

export const SCORE = {
  rarest: (rarity) => rarity,
  common: (rarity) => 100 - rarity,
  bullseye: (rarity, aim) => Math.max(0, 100 - 3 * Math.abs(rarity - aim)),
};

/** Seconds a word adds to the clock in Word chain. */
export const chainBonus = (rarity) => 2 + Math.round(rarity / 20);

/** Two answers for "Which is rarer?"; the gap narrows as the streak grows. */
export function pair(topic, streak, rand) {
  const span = Math.min(topic.size, 60), gap = Math.max(1.6, 5 - streak * 0.25);
  for (let tries = 0; tries < 200; tries++) {
    const a = Math.floor(rand() ** 1.6 * span), b = Math.floor(rand() ** 1.6 * span);
    if (topic.hidden.has(a) || topic.hidden.has(b)) continue;
    const ratio = (Math.max(a, b) + 1) / (Math.min(a, b) + 1);
    if (ratio >= gap && ratio <= gap * 5) return [a, b];
  }
  const seen = topic.top(31);
  return [seen[0], seen.at(-1)];
}

/** Party round: rarer is better, and matching somebody scores nothing for either. */
export function partyScores(ranks, topic) {
  return ranks.map((r, i) => r === null || ranks.some((o, j) => j !== i && o === r) ? 0 : topic.rarity(r));
}

/* ---------- chance and dates ---------- */

export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Day 1 is 1 December 2026, by the player's own calendar. */
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 1)) / 864e5) + 1);
export const dayDate = (n) => new Date(2026, 11, n);
