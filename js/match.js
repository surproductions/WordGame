// Working out which answer somebody means. "Brushing my teeth", "brush your
// teeth" and "brush teeth" are one answer, and a red onion is an onion.

/** The plain letters of an answer: its ID everywhere, saved counts included. */
export function key(s) {
  s = s.toLowerCase();
  if (/[^a-z0-9 ]/.test(s)) s = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, '');
  return s.trim().replace(/^(the|a|an) (?=.)/, '').replace(/ /g, '');
}

/** The same letters with a plural added or taken away. */
export function forms(k) {
  const out = [k + 's', k + 'es'];
  if (k.length > 3 && k.endsWith('s')) out.push(k.slice(0, -1));
  if (k.length > 4 && k.endsWith('es')) out.push(k.slice(0, -2));
  return out;
}

/* ---------- one word at a time ---------- */

// Words that never change what an answer is.
const FILLER = new Set('a an the and n my your his her their our its some of to in on at with for or im'.split(' '));

const pairs = (s) => new Map(s.trim().split(/\s+/).map((p) => p.split(':')));
// Different spellings, short forms and odd plurals of one word.
const SAME = pairs(`grey:gray colour:color tyre:tire aeroplane:airplane doughnut:donut yoghurt:yogurt jewellery:jewelry
  pyjama:pajama pjs:pajama pj:pajama jammies:pajama jammy:pajama mum:mom mam:mom mommy:mom mummy:mom liquorice:licorice whisky:whiskey moustache:mustache omelette:omelet
  aluminium:aluminum barbeque:barbecue bbq:barbecue telly:tv television:tv tele:tv bicycle:bike choc:chocolate photograph:photo
  fridge:refrigerator christmas:xmas centre:center theatre:theater metre:meter litre:liter fibre:fiber sabre:saber spectre:specter
  chili:chilli chile:chilli dr:doctor st:saint mt:mount mr:mister vs:versus capt:captain bros:brother jr:junior ok:okay iced:ice
  armour:armor flavour:flavor harbour:harbor favourite:favorite neighbour:neighbor plough:plow mould:mold cosy:cozy
  loo:toilet lavatory:toilet rubbish:trash garbage:trash mice:mouse geese:goose teeth:tooth feet:foot men:man women:woman children:child kid:child people:person lice:louse oxen:ox cacti:cactus octopi:octopus
  knives:knife wolves:wolf calves:calf leaves:leaf shelves:shelf scarves:scarf loaves:loaf halves:half hooves:hoof thieves:thief elves:elf lenses:lens irises:iris
  pic:photo picture:photo cellphone:phone mobile:phone smartphone:phone poo:poop
  zero:0 one:1 two:2 three:3 four:4 five:5 six:6 seven:7 eight:8 nine:9 ten:10 eleven:11 twelve:12
  1st:1 2nd:2 3rd:3 4th:4 5th:5 6th:6 7th:7 8th:8 third:3 fourth:4 fifth:5 sixth:6 seventh:7 eighth:8 twelfth:12`);
// Real words people type when they mean something else on the list.
const MIXED_UP = pairs(`hungry:hungary main:maine whales:wales grease:greece chile:chilli chilli:chile
  chief:chef manger:manager layer:lawyer plummer:plumber principle:principal kernel:colonel solider:soldier solder:soldier sailer:sailor casher:cashier wrapper:rapper
  symbols:cymbals symbol:cymbals base:bass liar:lyre orchard:orchid violate:violet orang:orange stationary:stationery phycology:psychology gymnasium:gym lows:lowes
  muscles:mussels muscle:mussels mussel:muscle mussels:muscle links:lynx mousse:moose dear:deer bare:bear hoarse:horse lama:llama turn:tern pidgin:pigeon flee:flea flees:flea aunt:ant aunts:ant tic:tick tics:tick
  beat:beet beats:beet leak:leek leaks:leek carat:carrot carats:carrot caret:carrot current:currant currents:currant plumb:plum plumbs:plum pares:pear time:thyme serial:cereal stake:steak source:sauce
  heal:heel heals:heel waste:waist feat:feet naval:navel hare:hair tale:tail hart:heart brows:eyebrows suite:suit suites:suit broach:brooch draw:drawer draws:drawers sheers:shears
  whole:hole wholes:hole ark:arc pi:pie hight:heights hights:heights deaf:death dieing:dying aries:ares led:lead cooper:copper sliver:silver`);
const ROMAN = pairs('ii:2 iii:3 iv:4 v:5 vi:6 vii:7 viii:8 ix:9 x:10 xi:11 xii:12 xiii:13 xiv:14 xv:15 xvi:16');

const ODD = { men: 'man', children: 'child', people: 'person', zzes: 'z' };
/** cats → cat, dishes → dish, berries → berry. Both ends of a comparison go through here, so odd results are fine. */
function singular(w) {
  if (w.length > 4 && /ies?$/.test(w)) return w.replace(/ies?$/, 'y');
  const odd = /^(.+)(men|children|people|zzes|(?:shel|wol|cal|hal|loa|el|kni|wi)ves)$/.exec(w);                    // snowmen, bookshelves, quizzes
  if (odd) return odd[1] + (ODD[odd[2]] ?? odd[2].replace(/(i?)ves$/, (_, i) => i ? 'ife' : 'f'));
  if (/(ch|sh|x|ss|zz|[^o]us)es$/.test(w) || w.length > 5 && /[^h]oes$/.test(w) && w !== 'canoes') w = w.slice(0, -2);
  else if (w.endsWith('che')) w = w.slice(0, -1);
  return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}

/** skating → skate, running → run, mashed → mash. */
function base(w) {
  const m = /^(.*[aeiouy].*?)(ing|(?<!e)ed)$/.exec(w);
  if (!m || w === 'earring') return w;
  const s = m[1];
  if (/([^aeioulsz])\1$/.test(s)) return s.slice(0, -1);
  return /[cvu]$|[bcdfgkpstz]l$|^[^aeiou]*[aeiouy][^aeiouwxy]$|[aeiou].*([^aeiou]at|i[sz])$/.test(s) ? s + 'e' : s;
}

const sorted = (s) => [...s].sort().join('');
/** Roughly how a word sounds: elefant and elephant, bage and beige. Vowels are where spelling goes wrong, so any will do. */
const spoken = (k) => k.replace(/^(?:k|g|p|w)(?=[nsr])(?=n|s[^h]|r)/, (c, i, w) => /^(kn|gn|pn|ps|wr)/.test(w) ? '' : c)
  .replace(/ph/g, 'f').replace(/pb/g, 'b').replace(/dg(?=[eiy])/g, 'j').replace(/g(?=[eiy])/g, 'j').replace(/igh/g, 'i').replace(/sc(?=[eiy])/g, 's')
  .replace(/c(?=[eiy])/g, 's').replace(/sh/g, 's').replace(/ch|ck|qu|[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/([^aeiou])le$/, '$1al')
  .replace(/(?<=.)h/g, '').replace(/[aeiou][aeiouyw]*|y/g, 'a').replace(/(.)\1+/g, '$1').replace(/(?<=..)a$/, '');
const undouble = (s) => s.replace(/([a-z])\1+/g, '$1');
function split(s) {
  s = s.toLowerCase();
  if (/[^a-z0-9 ]/.test(s)) s = s.normalize('NFD').replace(/\p{M}|['’.]/gu, '').replace(/&/g, ' and ');
  return s.split(/[^a-z0-9]+/).filter(Boolean);
}

/** One word in its plainest form. Lists repeat themselves, so each word is worked out once. */
const plain = new Map();
function plainest(w) {
  let p = plain.get(w);
  if (p === undefined) {
    const one = singular(SAME.get(w) ?? w);
    p = base(SAME.get(one) ?? one).replace(/i[sz](er?|ed?|)$/, 'iz$1');          // moisturiser, moisturizer
    plain.set(w, p);
  }
  return p;
}

/** The words that carry the meaning, each in its plainest form. */
export function words(s) {
  const all = split(s), kept = all.filter((w, i) => !FILLER.has(w) || w.length === 1 && i === all.length - 1);
  return (kept.length ? kept : all).map((w, i) => i && ROMAN.get(w) || plainest(w));
}

/** Edit distance where swapping two neighbours counts as one slip. */
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, prev] = [prev, row];
  }
  return prev[b.length];
}

/* ---------- one prompt at a time ---------- */

// Prompts whose answers are names. "Hillary Clinton" is no kind of Clinton, though a red onion is an onion.
const NAMES = new Set('country europe africa capital city president shakespeare greek superhero videogame boardgame disney carbrand shop element asia uscity landmark island river language fastfood film tvshow band cartoon famous cat dinosaur'.split(' '));
// Prompts where the start of an answer says enough: a Snickers bar is a Snickers, and reading a book is reading.
const STARTS = new Set('candy shop carbrand boardgame videogame dog subject fear winter trait fastfood film cat hobby'.split(' '));
// Words that add nothing to an answer, besides the ones in the prompt itself.
const SPARE = {
  boardgame: 'game', videogame: 'game', disney: 'movie film cartoon', greek: 'god goddess titan', shop: 'store', city: 'state', capital: 'city',
  icecream: 'flavor sorbet gelato swirl ripple crunch', superhero: 'hero', country: 'republic', trait: 'take have go do get', fear: 'being getting going fear scared', dance: 'dancing',
  sport: 'game match ball playing play', subject: 'class lesson studies', sandwich: 'slice', job: 'job worker', herb: 'powder leaf seed flake stick ground dried fresh', shakespeare: 'king', fruit: 'fruit', veg: 'veg veggie',
  cat: 'cat kitten', pet: 'pet', soup: 'soup cream', pasta: 'pasta', film: 'movie film', tvshow: 'show series programme program', band: 'group band', island: 'island isle islands', river: 'river', language: 'language', asia: 'republic',
  fastfood: 'restaurant fast food', hobby: 'hobby playing play doing going', myth: 'creature monster', cartoon: 'cartoon', noise: 'noise sound', hospital: 'hospital', dinosaur: 'dinosaur', uscity: 'city', airport: 'airport',
};
const MEASURE = /^(?:(?:an?|the|some|my) )?(?:\w+ )?(?:glass|cup|mug|bottle|bowl|slice|piece|pair|pack|packet|box|can|tin|bag|bar|plate|loaf|jar|tube|roll|set|bit|bunch|pile|lot|stick|type|kind|sheet|fear)(?:e?s)? of (.+)$/i;
// "Turn the lights off" is "turn off the lights", but pickled cheese isn't cheese and pickle.
const TURNS = /\b(of|on|off|out|up|away|down)\b/i;
const turned = (list) => list.slice().sort().join(' ');
const first = (map, k, v) => { if (k && !map.has(k)) map.set(k, v); };      // better-known answers come first and win

// All prompts' indexes together would take 60 MB, so only the latest few stay in memory.
const RECENT = 8, recent = [];

/** Finds answers in one prompt's list. Indexes are built when first needed: some lists run to thousands. */
export class Finder {
  constructor({ id, prompt, names, dictionary, single }) {
    Object.assign(this, { id, names, dictionary, single });
    this.spare = new Set(words((id === 'trait' ? '' : prompt.replace(/^Name /, '')) + ' ' + (SPARE[id] ?? '')));
  }

  /** Every accepted spelling. */
  get index() {
    if (!this.spellings) {
      this.spellings = new Map();
      this.names.forEach((n, rank) => { for (const alias of n.split('=')) first(this.spellings, key(alias), rank); });
    }
    return this.spellings;
  }

  /**
   * Every answer by meaning: whole, without the prompt's own words ("cheddar
   * cheese"), and in any order. `sounds` has doubled letters made single, the
   * commonest slip of all: brocolli, prosseco.
   */
  get meanings() {
    if (!this.senses) {
      const whole = new Map(), short = new Map(), mixed = new Map(), sounds = new Map(), aloud = new Map();
      this.names.forEach((n, rank) => {
        for (const alias of n.split('=')) {
          const w = words(alias), full = w.join(''), own = this.trim(w), k = undouble(key(alias)), heard = undouble(full);
          first(whole, full, rank);
          if (own.length < w.length) first(short, own.join(''), rank);
          if (w.length > 1) first(mixed, (TURNS.test(alias) ? '' : '?') + turned(w), rank);
          first(sounds, k, { rank, alias });
          if (heard !== k) first(sounds, heard, { rank, alias });
          if (rank < 400) for (const x of new Set([k, heard])) { const s = spoken(x); aloud.set(s, [...aloud.get(s) ?? [], { rank, k: x }]); }
        }
      });
      this.senses = { whole, short, mixed, sounds, aloud };
      recent.push(this);
      if (recent.length > RECENT) recent.shift().senses = null;
    }
    return this.senses;
  }
  trim(list) { return list.filter((w) => !this.spare.has(w)); }

  /**
   * The place of the answer in the list. Forgives plurals, spacing, small words
   * and typos (`typo`), and takes a particular kind of thing as the thing itself
   * (`kind`): a red onion is an onion.
   */
  find(text) {
    const k = key(text);
    if (!k) return null;
    const exact = this.index.get(k);
    if (exact !== undefined || this.single) return exact === undefined ? null : { rank: exact };
    let rank = this.exact(k) ?? this.means(text);
    if (rank !== undefined) return { rank };
    rank = this.slip(text);
    if (rank !== undefined) return { rank, typo: true };
    rank = this.broader(text);
    return rank === undefined ? null : { rank, kind: true };
  }

  /** The place of this spelling, give or take a plural. */
  exact(k) { return [k, ...forms(k)].map((f) => this.index.get(f)).find((r) => r !== undefined); }

  means(text) {
    const { whole, short, mixed } = this.meanings, w = words(text), own = this.trim(w), full = w.join('');
    return whole.get(full) ?? whole.get(own.join('')) ?? short.get(full)
      ?? (w.length > 1 ? mixed.get(turned(w)) ?? (TURNS.test(text) ? mixed.get('?' + turned(w)) : undefined) : undefined);
  }

  /** The closest spelling, if this looks like a typo. */
  slip(text) {
    const said = split(text), k = key(text), { sounds, aloud } = this.meanings;
    if (k.length < 4) return undefined;
    if (this.dictionary?.known(k)) return MIXED_UP.has(k) ? this.exact(MIXED_UP.get(k)) : undefined;       // a real word is a wrong answer, not a typo
    const real = this.dictionary && said.every((w) => w.length < 3 || this.dictionary.known(w));
    const plain = undouble(words(text).join('')), heard = undouble(k), typed = plain === heard ? [plain] : [plain, heard];
    const digits = plain.replace(/\D/g, ''), max = plain.length > 8 && !real ? 2 : 1, letters = real ? '' : sorted(heard);
    const same = sounds.get(heard);
    if (same?.rank < 400 && k.length > 4) return same.rank;
    let best, d = 4, dropped = false;
    if (!real) for (const t of typed)
      for (const { rank, k: other } of aloud.get(spoken(t)) ?? []) {
        if (other.length < 4 || t.length < 5 && (rank >= 150 || other[0] !== t[0])) continue;
        const e = distance(t, other, 3);
        if (e < d && e <= (t.length < 8 ? 2 : 3)) { d = e; best = rank; }
      }
    if (best !== undefined || k.length < 5) return best;
    if (same) return same.rank;
    d = max + 1;
    for (const [other, { rank, alias }] of sounds) {
      if (other.length < (rank < 150 ? 4 : 6)) continue;             // short and obscure names need a closer match
      const slack = rank < 150 ? max : 1;
      let e = max + 1;
      for (const t of typed) if (Math.abs(other.length - t.length) <= slack) e = Math.min(e, distance(t, other, slack));
      if (e > 1 && other.length > 6 && other.length === heard.length && other[0] === heard[0] && sorted(other) === letters) e = 1;   // leapord: right letters, wrong order
      if (e > slack || other.replace(/\D/g, '') !== digits) continue;   // Toy Story 5 is not Toy Story 4
      if (real && !this.misheard(said, split(alias))) continue;
      const longer = other.length > plain.length;                    // a missed letter is the likeliest slip
      if (e < d || (e === d && (rank < 150) >= (best < 150) && (longer > dropped || (longer === dropped && rank < best) || (rank < 150) > (best < 150)))) { d = e; best = rank; dropped = longer; }
    }
    return best;
  }

  /**
   * Mario Cart for Mario Kart: the words line up and one of them, not a tiny one,
   * should have been a longer or rarer word, or one that sounds the same. Nobody
   * writes "wire" for "wine".
   */
  misheard(said, meant) {
    if (said.length !== meant.length || said.length < 2) return false;
    const off = said.findIndex((w, i) => w !== meant[i]), { rank } = this.dictionary;
    return off >= 0 && said[off].length > 3 && said.every((w, i) => i === off || w === meant[i])
      && (meant[off].length > said[off].length || !(rank.get(meant[off]) < rank.get(said[off])) || spoken(plainest(said[off])) === spoken(plainest(meant[off])));
  }

  /** What a more particular answer is a kind of. */
  broader(text) {
    const { whole } = this.meanings, seek = (w) => { const k = w.join(''); return k.length > 2 ? whole.get(k) : undefined; };
    const at = (list) => { for (const w of list) { const rank = seek(w); if (rank !== undefined) return rank; } };
    const part = MEASURE.exec(text.trim())?.[1], w = words(text), rest = [];
    if (part) rest.push(words(part), this.trim(words(part)));        // a cup of tea
    if (/^\d+$/.test(w.at(-1))) rest.push(w.slice(0, -1));           // the next Toy Story
    const plain = at(rest), starts = STARTS.has(this.id) ? at(w.slice(1).map((_, i) => w.slice(0, -i - 1))) : undefined;   // Snickers bar
    if (plain !== undefined || NAMES.has(this.id)) return plain ?? starts;
    const ends = w.slice(1).map((_, i) => w.slice(i + 1));           // red onion
    const items = text.split(/\s*(?:,|&|\+|\band\b|\bwith\b|\bor\b)\s*/i).filter(Boolean).map(words);
    const end = at(items.length < 2 ? ends : seek(items.at(-1)) === undefined ? [...ends, ...items] : [...items, ...ends]);  // bacon and eggs, but a ham and cheese omelette
    return starts === undefined || end < starts ? end : starts;      // Aero mint, mint Aero
  }
}
