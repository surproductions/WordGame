// The hillside: 100 sheep, one of which is you.
import { rng } from './engine.js';

const sheep = (cls = '') => `<svg class="sheep ${cls}" aria-hidden="true"><use href="#sheep"/></svg>`;
export { sheep };

const HILLS = '<svg class="hills" aria-hidden="true"><use href="#hills"/></svg>';
const TREES = [[4, 6], [12, 14], [88, 3], [95, 12]].map(([x, y]) => `<svg class="tree" style="left:${x}%;top:${y}%;translate:-50%;aspect-ratio:3/4" aria-hidden="true"><use href="#tree"/></svg>`).join('');

function place(x, y, cls, inner) {
  return `<div class="s ${cls}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;z-index:${Math.round(y * 10)}">${inner}</div>`;
}

export function heroMeadow() {
  const r = rng('home');
  let html = '';
  for (let i = 0; i < 30; i++) {
    const x = 5 + (i % 10) * 10 + r() * 5, y = 40 + Math.floor(i / 10) * 17 + r() * 9;
    if (Math.abs(x - 50) < 17 && y > 48) continue;
    html += place(x, y, r() > .5 ? 'flip' : '', sheep());
  }
  return `<div class="meadow" aria-hidden="true">${HILLS}${TREES}${html}${place(50, 96, 'lead', sheep('black'))}</div>`;
}

/** The flock spread over the hill, with you waiting in front on the left. */
export function flock() {
  const r = rng('flock');
  let html = '';
  for (let i = 0; i < 99; i++) {
    const row = Math.floor(i / 11), x = 33 + (i % 11) * 6 + (row % 2) * 3 + (r() - .5) * 5, y = 35 + row * 6.8 + (r() - .5) * 8;
    html += place(x, y, r() > .5 ? 'flip' : '', sheep());
  }
  return `<div class="meadow" id="meadow" aria-hidden="true">${HILLS}${TREES}${html}${place(16, 84, 'you', sheep() + '<b hidden></b>')}</div>`;
}

/** Walks `n` of the hundred over to you; if nobody comes, you are the black sheep. */
export function gather(n, name, black, gold = false) {
  const m = document.getElementById('meadow');
  if (!m) return;
  m.parentElement.classList.add('shown');          // on a phone the meadow moves above the result
  const you = m.querySelector('.you'), tag = you.querySelector('b');
  tag.textContent = name; tag.hidden = false;
  you.classList.add('hop');
  if (black) you.querySelector('.sheep').classList.add(gold ? 'gold' : 'black');
  const r = rng(name), all = [...m.querySelectorAll('.s:not(.you)')].sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
  all.slice(0, Math.max(0, n - 1)).forEach((s, i) => {
    const turn = i * 2.4, far = 13 + Math.sqrt(i) * 3;
    const x = Math.max(4, Math.min(40, 17 + Math.cos(turn) * far * .9 + r() * 2)), y = Math.max(46, Math.min(98, 80 + Math.sin(turn) * far));
    s.style.left = x + '%'; s.style.top = y + '%'; s.style.zIndex = Math.round(y * 10) + (y > 84 ? 300 : 0);
    s.classList.toggle('flip', x < 16);
  });
  all.slice(Math.max(0, n - 1)).forEach((s) => {           // everyone else keeps their distance
    if (parseFloat(s.style.left) < 44) s.style.left = 44 + r() * 14 + '%';
  });
}
