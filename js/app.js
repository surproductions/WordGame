import * as E from './engine.js';
import { store, save, finish, remember, find, streak } from './store.js';
import { heroMeadow, flock, gather, sheep } from './meadow.js';
import { play } from './sound.js';
import { load, live, record, reject, status } from './live.js';

const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const say = (t) => { $('#live').textContent = t; };
const touch = matchMedia('(pointer:coarse)').matches;

const MODES = {
  rarest: { name: 'Rarest', tag: 'The fewer people who would say it, the more it scores.', f: '#a994dc', a: '80deg', pic: ['', '', 'black big'],
    how: 'Seven prompts. Give an answer that fits but that hardly anyone would think of. A one-of-a-kind answer is worth 100, the obvious one is worth nothing.', series: true },
  common: { name: 'Most common', tag: 'Read the room. Say what everybody else would say.', f: '#f0cd4e', a: '100deg', pic: ['', '', '', '', ''],
    how: 'Seven prompts, turned upside down. The single most popular answer is worth 100, and clever ones are worth next to nothing.', series: true },
  bullseye: { name: 'Bullseye', tag: 'Not too common, not too rare. Land on the target.', f: '#f2935c', a: '60deg', pic: ['', 'black', ''],
    how: 'Each prompt comes with a target on the rarity scale, from 0 for the obvious to 100 for the unheard of. You lose three points for every step you miss it by.', series: true },
  roundup: { name: 'Top ten', tag: 'One prompt, ten most popular answers, 75 seconds.', f: '#8fd06a', a: '120deg', pic: ['', '', '', ''],
    how: 'Fill the board with the ten most popular answers to a single prompt before time runs out. Guesses that miss cost nothing.' },
  chain: { name: 'Word chain', tag: 'Start with the last letter. Rare words buy you time.', f: '#d9a26c', a: '90deg', pic: ['', 'black', '', 'black'],
    how: 'Each word must begin with the last letter of the one before. You start with 20 seconds. Every word adds two to seven more, and rarer words add the most. No repeats, three letters or longer.' },
  rarer: { name: 'Which is rarer?', tag: 'Two answers. Pick the one fewer people would say.', f: '#7cc7d6', a: '75deg', pic: ['', 'black big'],
    how: 'Two answers to the same prompt. Tap the one you think fewer people would say. Three mistakes and it is over, and the pairs get closer as you go.' },
  party: { name: 'Pass the phone', tag: 'Two to six players on one screen. Match and you both get zero.', f: '#ef9db4', a: '105deg', pic: ['', 'black', '', 'black'],
    how: 'Everyone answers the same five prompts in secret, passing the device around. Rarer answers score more, but if two of you say the same thing, neither scores.' },
};

/* ---------- data ---------- */

let lib, loading;
const fetchWords = () => loading ??= (async () => {
  const get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path + ' ' + r.status); return r; };
  let got = 0;
  const read = async (path) => {
    const reader = (await get(path)).body.getReader(), decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text;
      got += value.length; text += decoder.decode(value, { stream: true });
      const w = $('#bytes'); if (w) w.textContent = `${(got / 1e6).toFixed(1)} MB of about 7.2 MB`;
    }
  };
  const [cats, words] = await Promise.all([read('data/categories.json'), read('data/words.txt')]);
  lib = E.buildTopics(JSON.parse(cats), new E.Words(words));
})().catch(() => { loading = null; });       // so the next try starts afresh
fetchWords();

async function ready() {
  const v = visit;
  if (!lib) screen('<p class="wait">Rounding up the dictionary…<br><span id="bytes"></span></p>');
  await fetchWords();
  if (!lib && v === visit) {
    screen('<div class="wait"><p>The word lists didn’t load. Check your connection.</p><button class="go" id="retry" type="button">Try again</button></div>');
    $('#retry').onclick = route;
  }
  return !!lib;
}

/* ---------- screens and clock ---------- */

let cleanup = [];          // timers and listeners belonging to the screen on show
let visit = 0;
let losing = null;         // during a game: says whether quitting now would lose anything
function screen(html, stake = null) {
  cleanup.forEach((f) => f()); cleanup = [];
  losing = stake; homeDay = 0;
  $('#quit').hidden = false; $('#quit span').textContent = stake ? 'Quit' : 'Home';
  app.innerHTML = html;
  scrollTo(0, 0);
}
function listen(target, type, fn) { target.addEventListener(type, fn); cleanup.push(() => target.removeEventListener(type, fn)); }

/**
 * Changes screen straight away instead of waiting for hashchange. iOS only opens
 * the keyboard for a box that gets focus while a tap is still being handled.
 */
function go(hash) {
  if (location.hash !== hash) { ours++; location.hash = hash; }
  route();
}
let ours = 0;              // hash changes made by go(), already on screen when their event arrives
const goHome = () => go('#home');
function quit() {
  if (!losing?.()) return goHome();
  dialog('Quit this game?', '<p>Your score so far won’t be saved.</p><div class="pair"><button class="go" id="d-quit" type="button">Quit</button><button class="quiet">Keep playing</button></div>');
  $('#d-close').hidden = true;
  $('#d-quit').onclick = () => { $('#dialog').close(); goHome(); };
}
$('#quit').onclick = quit;
$('.brand').onclick = (e) => { e.preventDefault(); quit(); };

/** A countdown you can add time to. seconds = 0 means no limit. */
function startClock(seconds, onEnd) {
  const bar = $('.clock'), fill = $('i', bar), out = $('#left');
  if (!seconds) { bar.style.visibility = 'hidden'; out.textContent = ''; return { stop() {}, add() {} }; }
  let end = performance.now() + seconds * 1000, full = seconds, id, last = performance.now();
  const stop = () => clearInterval(id);
  let away = 0;                                                      // when they left for a call or another app
  listen(document, 'visibilitychange', () => {
    if (document.hidden) away = performance.now();
    else if (away) { end += performance.now() - away; last = performance.now(); away = 0; }
  });
  const tick = () => {
    if (away) return;
    const now = performance.now();
    if ($('#dialog').open) end += now - last;                        // reading the rules or settings pauses the clock
    last = now;
    const left = Math.max(0, (end - performance.now()) / 1000);
    fill.style.transform = `scaleX(${Math.min(1, left / full)})`;
    bar.classList.toggle('low', left < 6);
    out.textContent = Math.ceil(left) + 's';
    if (!left) { stop(); onEnd(); }
  };
  id = setInterval(tick, 100); tick(); cleanup.push(stop);
  return { stop, add(s, cap) { end = Math.min(end + s * 1000, performance.now() + cap * 1000); full = Math.max(full, (end - performance.now()) / 1000); tick(); } };
}
const topBar = (left, right) => `<div class="top"><span>${left}</span><div class="clock"><i></i></div><span class="nums"><span id="left"></span><output id="score">${right}</output></span></div>`;
const answerBox = (button = 'Answer') => `<form class="answer" id="f"><label class="sr" for="a">Your answer</label><input id="a" maxlength="50" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><button class="go">${button}</button></form><p class="msg" id="msg" role="status"></p>`;
function refuse(text) {
  $('#msg').textContent = text; play('wrong');
  const f = $('#f'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); $('#a').select();
}

/* ---------- home ---------- */

let homeDay = 0;           // the day the home screen was drawn for, or 0 when it isn't showing
function home() {
  const day = E.dayNumber(), today = store.days[day], run = streak(day);
  const button = today?.done ? 'See today' : today?.results.length ? 'Finish today' : 'Play today';
  const note = today?.done ? `You scored ${total(today.results)} of 700. New prompts at midnight.` : 'Seven prompts, the same for everyone.';
  screen(`<section class="hero"><div class="sun"></div><div class="cloud" style="left:8%;top:70px"></div><div class="cloud" style="left:70%;top:150px"></div>
    <h1>Black Sheep</h1><p>Say what the rest of the flock won’t.</p>
    <div class="pair"><a class="go" href="#daily">${button}</a><button class="quiet" id="past" type="button">Past days</button></div>
    <p class="note">${note}${run ? ` ${run}-day streak.` : ''}</p>${heroMeadow()}</section>
    <section class="fields" aria-label="Game modes"><a class="field" href="#daily" style="--f:#9fd3ee;--a:80deg"><h2>Today’s seven</h2><p>Seven prompts, the same for everyone. New ones at midnight.</p><small>${today?.done ? `You scored ${total(today.results)}` : today?.results.length ? 'Started' : ''}</small><span class="pic">${['', 'black', ''].map((c) => sheep(c)).join('')}</span></a>${Object.entries(MODES).map(([id, m]) => `<a class="field" href="#${id}" style="--f:${m.f};--a:${m.a}"><h2>${m.name}</h2><p>${m.tag}</p><small>${store.best[id] ? 'Best ' + store.best[id] : ''}</small><span class="pic">${m.pic.map((c) => sheep(c)).join('')}</span></a>`).join('')}</section>
    <footer><p>Popularity starts as our estimate and shifts towards what players really say. Each result shows how many answers it’s based on.</p></footer>`);
  $('#quit').hidden = true; homeDay = day; $('#past').onclick = pastDays;
}

function pastDays() {
  const day = E.dayNumber(), rows = [];
  for (let d = day; d > Math.max(0, day - 30); d--) {
    const s = store.days[d];
    rows.push(`<button class="quiet" type="button" data-d="${d}">${E.dayDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}<small>${s?.done ? `${total(s.results)} points` : s?.results.length ? 'Started' : 'Not played'}</small></button>`);
  }
  dialog('Past days', `<p>Catch up on any of the last 30. Only today’s counts towards your streak.</p><div class="days">${rows.join('')}</div>`);
  $('#d-body').onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) { $('#dialog').close(); daily(+b.dataset.d); } };
}

/* ---------- intro ---------- */

function intro(id) {
  const m = MODES[id];
  const groups = ['Everything', 'Animals', 'Food and drink', 'Places', 'Pop culture', 'Everyday', ...(id === 'roundup' ? [] : ['Words'])];
  const chosen = groups.includes(store.group) ? store.group : 'Everything';
  const packs = id === 'chain' ? '' : `<fieldset><legend>Pick a pack</legend><div class="chips">${groups.map((g, i) => `<label><input type="radio" name="g" id="g${i}" value="${g}" ${g === chosen ? 'checked' : ''}><span>${g}</span></label>`).join('')}</div></fieldset>`;
  screen(`<section class="sheet"><div class="inner"><h1>${m.name}</h1><p class="lead-in">${m.how}</p>${packs}
    ${id === 'party' ? `<fieldset class="names"><legend>Who’s playing?</legend><div class="names" id="names"></div><div class="pair"><button class="quiet" type="button" id="more">Add a player</button><button class="quiet" type="button" id="less">Remove one</button></div></fieldset>` : ''}
    <button class="go" id="start" type="button">Start</button></div>${flock()}</section>`);
  if (id === 'party') {
    const draw = () => {
      $('#names').innerHTML = store.names.map((n, i) => `<label><span class="sr">Player ${i + 1}</span><input id="p${i}" maxlength="16" placeholder="Player ${i + 1}" value="${esc(n)}"></label>`).join('');
      $('#more').disabled = store.names.length >= 6; $('#less').disabled = store.names.length <= 2;
    };
    $('#names').oninput = (e) => { store.names[+e.target.id.slice(1)] = e.target.value; save(); };
    $('#more').onclick = () => { if (store.names.length < 6) store.names.push(''); save(); draw(); };
    $('#less').onclick = () => { if (store.names.length > 2) store.names.pop(); save(); draw(); };
    draw();
  }
  $('#start').onclick = async () => {
    store.group = $('input[name=g]:checked')?.value ?? store.group; save();
    const v = visit;
    if ((lib || await ready()) && v === visit) start(id);
  };
  if (!touch) $('#start').focus({ preventScroll: true });
}

function deal(n, options) {
  const p = lib.pick(n, { group: store.group, recent: store.recent, ...options });
  remember(p.ids);
  return p.topics;
}
function start(id) {
  if (MODES[id].series) {
    const topics = deal(7);
    load(topics, poolOf(id));
    series({ id, seed: Math.random(), topics, results: [], aims: topics.map((t) => t.target(Math.random())) });
  } else ({ roundup, chain, rarer, party })[id]();
}

/* ---------- series: daily, rarest, most common, bullseye ---------- */

/** Answers are counted apart: people aiming to be rare don't say what people aiming to be common say. */
const poolOf = (id) => id === 'common' || id === 'roundup' ? 'common' : 'rare';

const badge = (r) => { const l = E.level(r); return `<span class="badge ${l.id}">${l.name}</span>`; };
const total = (results) => results.reduce((s, r) => s + r.points, 0);

async function daily(day) {
  const v = visit;
  if (!lib && !await ready() || v !== visit) return;
  const now = day === E.dayNumber(), saved = store.days[day] ?? { results: [], onTime: now };
  const run = { id: 'daily', day, seed: day, now, saved, topics: lib.daily(day), results: saved.results };
  if (saved.done) ending(run, false); else { load(run.topics, 'rare'); series(run); }
}

const scale = (rarity, aim) => `<div class="scale">${aim === undefined ? '' : `<u style="left:${aim}%" data-n="${aim}"></u>`}${rarity === null ? '' : `<i style="left:${rarity}%"></i>`}</div>`;

function series(run) {
  const i = run.results.length, base = run.topics[i], topic = base, pool = poolOf(run.id), aim = run.aims?.[i], aiming = run.id === 'bullseye';
  const score = E.SCORE[run.id === 'daily' ? 'rarest' : run.id];
  screen(`<section class="play">${topBar(`${i + 1} of ${run.topics.length}`, total(run.results))}
    <div class="ask"><h1>${topic.prompt}</h1>${aiming ? scale(null, aim) : ''}${answerBox()}<button class="link" id="skip" type="button">Skip this one</button></div>${flock()}</section>`, () => run.id !== 'daily' && run.results.length > 0 && run.results.length < run.topics.length);   // the daily picks up where you left off
  const input = $('#a');
  input.focus({ preventScroll: true });
  if (!i) warm(base);
  const done = (text) => {
    const topic = live(base, pool), hit = text ? topic.match(text) : null;   // counts may have arrived since the prompt appeared
    if (hit) hit.said = text.trim();
    clock.stop();
    if (hit && !aiming) record(topic, pool, hit.name);
    const gold = !aiming && pool === 'rare' ? base.golden(run.seed) : [];
    const rarity = !hit ? null : gold.includes(hit.name) ? 100 : topic.rarity(hit.rank), points = hit ? score(rarity, aim) : 0;
    run.results.push({ prompt: topic.prompt, name: hit?.name ?? null, rarity, points });
    const over = run.results.length === run.topics.length;
    if (run.day) { store.days[run.day] = Object.assign(run.saved, { results: run.results, done: over, onTime: run.saved.onTime && run.now }); save(); }
    if (over) run.record = finish(run.id, total(run.results));      // saved now, in case they leave before the score
    if (rarity >= E.BLACK) find(hit.name, topic.prompt);
    reveal(run, topic, hit, rarity, points, aiming ? aim : undefined, gold);
  };
  const clock = startClock(store.seconds, () => done(input.value));   // whatever is typed at the bell counts
  $('#skip').onclick = () => done('');
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    if (topic.match(input.value)) return done(input.value);
    reject(topic, input.value); refuse(`“${input.value.trim()}” isn’t on the list. Try another.`);
  };
}

/** Gets a prompt ready to understand typos, at a moment nobody is typing. The longest lists take a tenth of a second. */
const warm = (topic, ms = 600) => { if (topic && !topic.finder.single) setTimeout(() => topic.finder.meanings, ms); };

const people = (share) => `${share < 0.01 ? 'Under 0.01%' : `About ${E.percent(share)}`} of people would say it`;

function bars(topic, mine) {
  const top = topic.top(5), most = topic.share(top[0]);
  const row = (r) => `<div class="${r === mine ? 'mine' : ''}" style="--w:${Math.max(3, 100 * topic.share(r) / most)}%"><span>${esc(topic.name(r))}</span><span>${E.percent(topic.share(r))}</span></div>`;
  return `<div class="bars">${top.map(row).join('')}${mine != null && !top.includes(mine) ? row(mine) : ''}</div>`;
}

const source = (topic) => topic.votes ? `Based on ${topic.votes.toLocaleString()} player ${topic.votes === 1 ? 'answer' : 'answers'}${topic.votes < 1000 ? ' and our starting estimate' : ''}.`
  : status.reachable ? 'Our estimate. No player answers here yet.' : 'Our estimate, not a player count.';

const FEW = 8, MORE = 60;
const word = (topic, r, mine) => `<li${topic.name(r) === mine ? ' class="mine"' : ''}>${esc(topic.name(r))}</li>`;

/** Every level for this prompt, with the words that belong to it. */
function ladder(topic, gold, mine) {
  const rows = topic.byLevel(gold).map(({ level: l, ranks }, i) => {
    const few = ranks.slice(0, FEW), own = ranks.find((r) => topic.name(r) === mine);
    if (own !== undefined && !few.includes(own)) few.unshift(own);
    const shares = ranks.map((r) => topic.share(r)), hi = E.percent(Math.max(...shares)), lo = E.percent(Math.min(...shares));
    const left = ranks.length - few.length;
    return `<section${own !== undefined ? ' class="here"' : ''}><h3><span class="badge ${l.id}">${l.name}</span><small>${hi === lo ? hi : lo.startsWith('under') ? `${hi} or less` : `${lo} to ${hi}`}</small></h3>
      <ul>${few.map((r) => word(topic, r, mine)).join('')}${left ? `<li><button type="button" data-level="${i}">+${left.toLocaleString()} more</button></li>` : ''}</ul></section>`;
  }).join('');
  return `<div class="ladder"><h2>Answers by rarity <small>and how many people say each one</small></h2>${rows}</div>`;
}

/** Makes the “more” buttons add the next batch of words. */
function climb(topic, gold) {
  const levels = topic.byLevel(gold);
  $('.ladder').onclick = (e) => {
    const b = e.target.closest('[data-level]');
    if (!b) return;
    const list = b.closest('ul'), shown = new Set([...list.querySelectorAll('li:not(:has(button))')].map((li) => li.textContent));
    const rest = levels[+b.dataset.level].ranks.filter((r) => !shown.has(topic.name(r)));
    b.parentElement.insertAdjacentHTML('beforebegin', rest.slice(0, MORE).map((r) => word(topic, r)).join(''));
    if (rest.length > MORE) b.textContent = `+${(rest.length - MORE).toLocaleString()} more`; else b.parentElement.remove();
  };
}

function reveal(run, topic, hit, rarity, points, aim, gold) {
  const last = run.results.length === run.topics.length;
  document.activeElement?.blur();
  $('.top output').textContent = total(run.results);
  $('.ask').outerHTML = `<div class="result"><div><p>${topic.prompt}</p><h1>${hit ? esc(hit.name) : 'No answer'}</h1>
      <p class="pts">+${points} ${hit ? badge(rarity) : ''}</p>
      <p>${hit ? people(topic.share(hit.rank)) : 'Nothing said, nothing scored'}.${hit?.typo ? ' We fixed your spelling.' : hit?.kind ? ` We counted “${esc(hit.said)}” as ${esc(hit.name)}.` : ''}</p>${scale(rarity, aim)}</div>
    <div><h2>Top answers</h2>${bars(topic, hit?.rank)}<p class="also source">${source(topic)}</p></div>
    <div class="row"><button class="go" id="next" type="button">${last ? 'See your score' : 'Next prompt'}</button></div>
    ${ladder(topic, gold, hit?.name)}</div>`;
  climb(topic, gold); warm(run.topics[run.results.length], 300);
  if (hit) gather(Math.round(topic.share(hit.rank)), hit.name, rarity >= E.BLACK, rarity === 100);
  play(rarity >= E.BLACK ? 'baa' : points >= 50 ? 'good' : 'poor');
  say(`${hit ? hit.name : 'No answer'}, ${points} points`);
  const next = $('#next'), shown = performance.now();
  next.onclick = () => { if (performance.now() - shown > 350) last ? ending(run, true) : series(run); };
  next.focus({ preventScroll: true });
}

function ending(run, fresh) {
  const score = total(run.results), record = fresh && run.record, max = run.results.length * 100;   // small packs have fewer than seven prompts
  const title = run.day ? E.dayDate(run.day).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : MODES[run.id].name;
  const golds = run.results.filter((r) => r.rarity === 100).length, blacks = run.results.filter((r) => r.rarity >= E.BLACK).length - golds;
  const verdict = run.id === 'common' ? (score >= max * .7 ? 'You know this flock well.' : score < max * .3 ? 'You wandered off on your own.' : 'The flock is still a bit of a mystery.')
    : run.id === 'bullseye' ? (score >= max * .7 ? 'Sharp aim.' : score < max * .3 ? 'Wide of the mark.' : 'Getting closer.')
    : `${golds ? `${golds} Golden Fleece${golds > 1 ? 's' : ''}! ` : ''}${blacks ? `${blacks} black sheep found.` : golds ? '' : score < max * .3 ? 'You blend right in.' : 'No black sheep this time.'}`;
  screen(`<section class="sheet"><div class="inner"><h1>${title}</h1><p class="total">${score}<small> / ${max}</small></p>
    <p class="lead-in">${record ? 'Your best yet. ' : ''}${verdict}</p>
    <div class="pair"><button class="go" id="again" type="button">${run.day ? 'Play Rarest' : 'Play again'}</button>${run.day ? '<button class="quiet" id="copy" type="button">Copy result</button>' : ''}<a class="quiet" href="#home">All modes</a></div>
    <ol class="list">${run.results.map((r) => `<li><span>${r.prompt}</span><b>${r.name ? `${esc(r.name)} ${badge(r.rarity)}` : 'No answer'}</b><strong>${r.points}</strong></li>`).join('')}</ol></div></section>`);
  $('#again').onclick = () => { if (run.day) go('#rarest'); else start(run.id); };
  if (run.day) $('#copy').onclick = async (e) => {
    const squares = run.results.map((r) => r.rarity === null ? '❌' : E.level(r.rarity).square).join('');
    e.target.textContent = await copy(`Black Sheep, ${title}\n${squares}\n${score}/${max}`) ? 'Copied' : 'Couldn’t copy';
  };
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* missing in the iOS app and on http */ }
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  box.style.cssText = 'position:fixed;opacity:0';
  document.body.append(box); box.select();
  const ok = document.execCommand('copy'); box.remove();
  return ok;
}

/** Shared ending for the modes with a single score. */
function scoreEnd(id, score, unit, body) {
  const record = finish(id, score);
  screen(`<section class="sheet"><div class="inner"><h1>${MODES[id].name}</h1><p class="total">${score}<small> ${unit}</small></p>
    <p class="lead-in">${record ? 'Your best yet.' : store.best[id] ? `Your best is ${store.best[id]}.` : ''}</p>
    <div class="pair"><button class="go" id="again" type="button">Play again</button><a class="quiet" href="#home">All modes</a></div>${body}</div></section>`);
  const shown = performance.now();                 // they may still be typing when time runs out
  $('#again').onclick = () => { if (performance.now() - shown > 700) start(id); };
  $('#again').focus({ preventScroll: true });
}

/* ---------- top ten ---------- */

function roundup() {
  const [base] = deal(1, { words: false, group: store.group === 'Words' ? 'Everything' : store.group });
  const got = new Set(), others = [];
  let topic = base, top = null;
  const settle = () => { if (!top) { topic = live(base, 'common'); top = topic.top(10); } };   // counts can arrive until the first guess
  load([base], 'common'); warm(base);
  screen(`<section class="play quick">${topBar('Top ten', '0')}<div class="ask"><h1>${topic.prompt}</h1>${answerBox('Try it')}<div class="board" id="board"></div><button class="link" id="stop" type="button">Give up</button></div></section>`, () => got.size + others.length > 0);
  const draw = () => { $('#board').innerHTML = Array.from({ length: 10 }, (_, i) => { const r = top?.[i], on = got.has(r); return `<div class="${on ? 'got' : ''}"><b>${i + 1}</b><span>${on ? esc(topic.name(r)) : ''}</span></div>`; }).join(''); };
  draw(); $('#msg').textContent = 'Ten to find. Wrong guesses cost nothing.'; $('#a').focus({ preventScroll: true });
  const end = () => {
    settle();
    play(got.size > 5 ? 'good' : 'poor');
    scoreEnd('roundup', got.size, 'of 10', `<h2>${topic.prompt}</h2><div class="board">${top.map((r, i) => `<div class="${got.has(r) ? 'got' : 'missed'}"><b>${i + 1}</b><span>${esc(topic.name(r))}</span></div>`).join('')}</div>${others.length ? `<p>You also said ${others.map((r) => `${esc(topic.name(r))} (${r + 1})`).join(', ')}.</p>` : ''}`);
  };
  const clock = startClock(store.seconds && 75, end);
  $('#stop').onclick = end;
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    settle();
    const input = $('#a'), text = input.value.trim(), hit = topic.match(text);
    if (!text) return;
    if (!hit) { reject(topic, text); return refuse(`“${text}” isn’t on the list.`); }
    if (got.has(hit.rank) || others.includes(hit.rank)) return refuse(`You’ve already said ${hit.name}.`);
    input.value = '';
    if (!top.includes(hit.rank)) { others.push(hit.rank); $('#msg').textContent = `${hit.name} is number ${hit.rank + 1}.`; play('poor'); return; }
    got.add(hit.rank); draw(); play('good');
    $('#score').textContent = got.size; $('#msg').textContent = `${hit.name} is on the board.`;
    if (got.size === 10) { clock.stop(); end(); }
  };
}

/* ---------- word chain ---------- */

function chain() {
  const words = lib.words, openers = words.list.slice(200, 3000).filter((w) => w.length > 3 && w.length < 8 && /[adeghklmnoprst]$/.test(w));
  const used = [openers[Math.floor(Math.random() * openers.length)]];
  let score = 0, best = null;
  screen(`<section class="play quick">${topBar('0 words', '0')}<div class="ask"><p>Next word starts with the marked letter</p><h1 class="chain" id="now"></h1>${answerBox('Add')}<p class="trail" id="trail"></p></div>${flock()}</section>`, () => used.length > 1);
  const draw = () => {
    const w = used.at(-1);
    $('#now').innerHTML = `${w.slice(0, -1)}<mark>${w.at(-1)}</mark>`;
    $('#trail').textContent = used.slice(-8, -1).join(' → ');
  };
  draw(); $('#a').focus({ preventScroll: true });
  const clock = startClock(20, () => {
    play('poor');
    scoreEnd('chain', score, score === 1 ? 'point' : 'points', `<p>${used.length - 1} ${used.length === 2 ? 'word' : 'words'}${best ? `, and your rarest was <b>${best.w}</b>` : ''}.</p><p class="trail">${used.join(' → ')}</p>`);
  });
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    const input = $('#a'), typed = input.value.trim(), w = E.key(typed), need = used.at(-1).at(-1);
    if (!typed) return;
    if (w[0] !== need) return refuse(`It has to start with ${need.toUpperCase()}.`);
    if (w.length < 3) return refuse('Three letters or longer.');
    if (used.includes(w)) return refuse('You’ve used that one.');
    if (/\s/.test(typed)) return refuse('One word at a time.');
    if (!words.has(w)) return refuse(`“${typed}” isn’t in the dictionary.`);
    const rarity = words.rarity(w), bonus = E.chainBonus(rarity), points = 10 + rarity;
    used.push(w); score += points; input.value = '';
    if (!best || rarity > best.rarity) best = { w, rarity };
    clock.add(bonus, 40);
    draw(); play(rarity >= 75 ? 'baa' : 'good');
    $('.top>span').textContent = `${used.length - 1} ${used.length === 2 ? 'word' : 'words'}`;
    $('#score').textContent = score; $('#msg').textContent = `+${points} points, +${bonus} seconds`;
  };
}

/* ---------- which is rarer? ---------- */

function rarer() {
  let right = 0, lives = 3, queue = [];
  const round = () => {
    if (!queue.length) { queue = deal(12); load(queue, 'rare'); }
    const topic = live(queue.pop(), 'rare'), two = E.pair(topic, right, Math.random), rare = Math.max(...two);
    screen(`<section class="play">${topBar(`${lives} ${lives === 1 ? 'life' : 'lives'} left`, right)}<div class="ask"><p>Which would fewer people say?</p><h1>${topic.prompt}</h1>
      <div class="duo">${two.map((r) => `<button type="button" data-r="${r}">${esc(topic.name(r))}<small></small></button>`).join('')}</div><div class="after" id="after"></div></div>${flock()}</section>`, () => right > 0 || lives < 3);
    startClock(0);
    const buttons = [...document.querySelectorAll('.duo button')];
    const choose = (b) => {
      if (b.disabled) return;
      const ok = +b.dataset.r === rare;
      if (ok) right++; else lives--;
      buttons.forEach((x) => { x.disabled = true; const r = +x.dataset.r; if (r === rare) x.classList.add('right'); $('small', x).textContent = people(topic.share(r)).replace(' of people would say it', ''); });
      gather(Math.round(topic.share(rare)), topic.name(rare), true);
      play(ok ? 'good' : 'wrong'); say(ok ? 'Right' : 'Wrong');
      $('#score').textContent = right; $('.top>span').textContent = `${lives} ${lives === 1 ? 'life' : 'lives'} left`;
      $('#after').innerHTML = `<span>${ok ? 'Right' : 'Not this time'}</span><button class="go" id="next" type="button">${lives ? 'Next pair' : 'See your score'}</button>`;
      $('#next').onclick = () => lives ? round() : scoreEnd('rarer', right, 'right', '');
      $('#next').focus({ preventScroll: true });
    };
    buttons.forEach((b) => { b.onclick = () => choose(b); });
    listen(document, 'keydown', (e) => { if ($('#dialog').open) return; if (e.key === 'ArrowLeft') choose(buttons[0]); if (e.key === 'ArrowRight') choose(buttons[1]); });
  };
  round();
}

/* ---------- pass the phone ---------- */

function party() {
  const names = store.names.map((n, i) => n.trim() || `Player ${i + 1}`), topics = deal(5), scores = names.map(() => 0);
  load(topics, 'rare');
  let round = 0, said = [];
  const started = () => round > 0 || said.length > 0;
  const handoff = () => {
    const who = names[said.length];
    if (!said.length) warm(topics[round], 300);
    screen(`<section class="sheet"><div class="inner"><p>Round ${round + 1} of ${topics.length}</p><h1>Pass it to <bdi>${esc(who)}</bdi></h1><p class="lead-in">Everyone else, look away.</p><button class="go" id="go" type="button">I’m ${esc(who)}</button></div>${flock()}</section>`, started);
    $('#go').onclick = ask;
  };
  const ask = () => {
    const topic = topics[round];
    screen(`<section class="play">${topBar(`<bdi>${esc(names[said.length])}</bdi>`, '')}<div class="ask"><h1>${topic.prompt}</h1>${answerBox()}<button class="link" id="skip" type="button">Skip</button></div>${flock()}</section>`, started);
    $('#a').focus({ preventScroll: true });
    const done = (hit) => { clock.stop(); said.push(hit); said.length < names.length ? handoff() : show(); };
    const clock = startClock(store.seconds, () => done(topic.match($('#a').value)));
    $('#skip').onclick = () => done(null);
    $('#f').onsubmit = (e) => {
      e.preventDefault();
      const text = $('#a').value.trim(), hit = topic.match(text);
      if (!text) return;
      if (hit) return done(hit);
      reject(topic, text); refuse(`“${text}” isn’t on the list. Try another.`);
    };
  };
  const show = () => {
    const topic = live(topics[round], 'rare'), ranks = said.map((h) => h ? topic.match(h.name).rank : null), points = E.partyScores(ranks, topic);
    points.forEach((p, i) => { scores[i] += p; });
    const last = ++round === topics.length, high = Math.max(...scores), winners = names.filter((_, i) => scores[i] === high);
    screen(`<section class="sheet"><div class="inner"><p>${topic.prompt}</p><h1>${last ? (winners.length > 1 ? 'It’s a draw' : `${esc(winners[0])} wins`) : 'The answers'}</h1>
      <ol class="list">${names.map((n, i) => `<li><span><bdi>${esc(n)}</bdi>, ${scores[i]} in total</span><b>${said[i] ? esc(said[i].name) : 'No answer'}${ranks[i] !== null && ranks.filter((r) => r === ranks[i]).length > 1 ? ' (matched)' : ''}</b><strong>+${points[i]}</strong></li>`).join('')}</ol>
      <div class="pair"><button class="go" id="next" type="button">${last ? 'Play again' : 'Next round'}</button>${last ? '<a class="quiet" href="#home">All modes</a>' : ''}</div></div></section>`, last ? null : started);
    play(Math.max(...points) >= E.BLACK ? 'baa' : 'good');
    said = [];
    $('#next').onclick = last ? party : handoff;
  };
  handoff();
}

/* ---------- dialogs ---------- */

function dialog(title, body) {
  $('#d-title').textContent = title; $('#d-body').innerHTML = body; $('#d-body').onclick = null; $('#d-close').hidden = false;
  $('#dialog').showModal(); $('#dialog').scrollTop = 0;
}
$('#b-how').onclick = () => dialog('How to play', `<p>You get a prompt, such as “Name a fruit”. Type one thing that fits. Then you see what percentage of people would have said the same, and every level with the answers in it.</p>
  <ul><li>In most modes, rarer is better. The obvious answer scores 0 and a Black Sheep scores 95 or more.</li><li>A wrong answer costs nothing but time, so try again.</li><li>Plurals, spacing and small typos are forgiven. A “red onion” counts as an onion.</li><li>If the clock runs out, whatever you’ve typed counts.</li></ul>
  <h3>Rarity levels</h3><ul class="levels">${E.LEVELS.map((l) => `<li><span class="badge ${l.id}">${l.name}</span><span>${l.at === 100 ? 100 : `${l.at}+`}</span><span>${l.about}</span></li>`).join('')}</ul>
  <h3>Where the numbers come from</h3><p>Every prompt starts with our estimate: common answers ranked by hand, the rest by how often they appear in written English. As people play, their answers take over. Your first answer to each prompt is counted once for Rarest and the daily, and once for Most common.</p><p>Answers are saved with a random ID, never your name. We also note answers the game turned down, so missing ones can be added. You can turn all of this off in Settings.</p>
  <h3>Modes</h3><ul>${Object.values(MODES).map((m) => `<li><b>${m.name}.</b> ${m.tag}</li>`).join('')}</ul>`);
$('#b-stats').onclick = () => {
  const days = Object.values(store.days).filter((d) => d.done);
  const plays = Object.values(store.plays).reduce((a, b) => a + b, 0);
  dialog('Your stats', `<div class="stat"><p><b>${plays}</b>games</p><p><b>${streak(E.dayNumber())}</b>day streak</p><p><b>${days.length ? Math.max(...days.map((d) => total(d.results))) : 0}</b>best daily</p></div>
    <h3>Best by mode</h3>${Object.entries(MODES).some(([id]) => store.best[id]) ? `<ul class="list">${Object.entries(MODES).filter(([id]) => store.best[id]).map(([id, m]) => `<li><b>${m.name}</b><strong>${store.best[id]}</strong></li>`).join('')}</ul>` : '<p>Finish a game to set your first best.</p>'}
    <h3>Your black sheep</h3><p>${store.finds.length ? store.finds.slice(0, 60).map((f) => esc(f.name)).join(', ') : 'Answers that reach Black Sheep or better are kept here.'}</p>`);
};
$('#b-settings').onclick = () => {
  dialog('Settings', `<label class="set" for="s-time">Time for each prompt<select id="s-time">${[[15, '15 seconds'], [25, '25 seconds'], [45, '45 seconds'], [0, 'No limit']].map(([v, t]) => `<option value="${v}" ${v === store.seconds ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="set" for="s-sound">Sound<input type="checkbox" id="s-sound" ${store.sound ? 'checked' : ''}></label>
    <label class="set" for="s-share">Share my answers and rejected guesses, anonymously<input type="checkbox" id="s-share" ${store.share ? 'checked' : ''}></label><p>Changes to the time apply from the next prompt.</p>`);
  $('#s-time').onchange = (e) => { store.seconds = +e.target.value; save(); };
  $('#s-share').onchange = (e) => { store.share = e.target.checked; save(); };
  $('#s-sound').onchange = (e) => { store.sound = e.target.checked; save(); if (store.sound) play('baa'); };
};

/* ---------- routes ---------- */

function route() {
  visit++;
  const id = location.hash.slice(1);
  if ($('#dialog').open) $('#dialog').close();
  if (id === 'daily') daily(E.dayNumber()); else if (MODES[id]) intro(id); else home();
}
addEventListener('hashchange', (e) => {
  if (ours) ours--;
  else if (losing?.() && !$('#dialog').open) { ours++; location.hash = new URL(e.oldURL).hash; quit(); }     // Back asks first, like Quit; a second Back leaves
  else route();
});
addEventListener('storage', () => { if (homeDay) home(); });       // played in another tab
document.addEventListener('visibilitychange', () => { if (!document.hidden && homeDay && homeDay !== E.dayNumber()) home(); });
route();
// iOS lays the keyboard over the page, so make the page longer by as much: then whatever is under it can be scrolled into view.
visualViewport?.addEventListener('resize', () => {
  const hidden = document.documentElement.clientHeight - visualViewport.height * visualViewport.scale;
  document.body.style.cssText = hidden > 80 ? `min-height:calc(100% + ${hidden}px);padding-bottom:${hidden}px` : '';
});
// Buttons leave the cursor in the box, so the keyboard stays up while you tap. If it closed first, iOS could lose the tap.
/**
 * iOS now and then shows a button as touched but never sends its click. If none arrives soon after a finger
 * lifts off the button it went down on, press it here. A click that turns up after that is dropped, so it can't
 * land on whatever is on screen by then.
 */
let finger = null, owed = 0, pressed = 0;
document.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0], button = e.target.closest?.('button');
  pressed = 0;                                       // a new tap counts
  finger = e.touches.length === 1 && button ? { button, x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
}, { passive: true });
document.addEventListener('touchcancel', () => { finger = null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  const f = finger, t = e.changedTouches[0]; finger = null;
  if (!f || e.timeStamp - f.at > 500 || Math.hypot(t.clientX - f.x, t.clientY - f.y) > 10) return;
  clearTimeout(owed);
  owed = setTimeout(() => { if (f.button.isConnected && !f.button.disabled) { pressed = performance.now(); f.button.click(); } }, 350);
}, { passive: true });
document.addEventListener('click', (e) => {
  if (!e.isTrusted) return;
  clearTimeout(owed);
  if (pressed && performance.now() - pressed < 700) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
document.addEventListener('mousedown', (e) => { if (e.target.closest('.ask button, header button') && document.activeElement === $('#a')) e.preventDefault(); });
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(link.hash); }
});
