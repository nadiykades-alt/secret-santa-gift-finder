// Background music: "Silent Night" (Gruber, 1818 — public domain), played as a soft music box
// synthesised in the browser with Web Audio. No audio files, nothing to license.
// On by default (it starts with the first click or tap, as browsers require); the note button
// in the corner turns it off and on. The choice is remembered.

const btn = document.getElementById('music');
const KEY = 'giftfinder.music';

// note -> frequency
const A4 = 440;
const SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
const freq = (n) => {
  const [, l, o] = n.match(/^([A-G])(\d)$/);
  return A4 * 2 ** ((SEMI[l] + (o - 4) * 12) / 12);
};

// melody in eighth-note units (6/8)
const M = [
  ['G4', 1.5], ['A4', .5], ['G4', 1], ['E4', 3],
  ['G4', 1.5], ['A4', .5], ['G4', 1], ['E4', 3],
  ['D5', 2], ['D5', 1], ['B4', 3],
  ['C5', 2], ['C5', 1], ['G4', 3],
  ['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', .5], ['A4', 1],
  ['G4', 1.5], ['A4', .5], ['G4', 1], ['E4', 3],
  ['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', .5], ['A4', 1],
  ['G4', 1.5], ['A4', .5], ['G4', 1], ['E4', 3],
  ['D5', 2], ['D5', 1], ['F5', 1.5], ['D5', .5], ['B4', 1],
  ['C5', 3], ['E5', 3],
  ['C5', 1.5], ['G4', .5], ['E4', 1], ['G4', 1.5], ['F4', .5], ['D4', 1],
  ['C4', 6],
];
// one soft bass note per bar (6 eighths)
const BASS = ['C3', 'C3', 'G2', 'C3', 'F2', 'C3', 'F2', 'C3', 'G2', 'C3', 'G2', 'C3'];
const EIGHTH = 0.3; // seconds — slow and calm
const LOOP = M.reduce((s, [, d]) => s + d, 0) * EIGHTH + 2.4;

let ctx = null;
let master = null;
let timer = null;
let playing = false;

function bell(t, f, gain, len) {
  // music-box tine: fundamental + two soft partials, fast attack, long exponential decay
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  g.connect(master);
  for (const [mult, amp, type] of [[1, 1, 'sine'], [2, 0.28, 'sine'], [3.01, 0.08, 'triangle']]) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = type;
    o.frequency.value = f * mult;
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}

function schedule(start) {
  let t = start;
  for (const [n, d] of M) {
    bell(t, freq(n), 0.16, Math.max(1.6, d * EIGHTH * 2.2));
    t += d * EIGHTH;
  }
  BASS.forEach((n, i) => bell(start + i * 6 * EIGHTH, freq(n), 0.07, 2.6));
}

function loop() {
  const start = ctx.currentTime + 0.1;
  schedule(start);
  timer = setTimeout(loop, LOOP * 1000);
}

async function play() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (!master) {
    master = ctx.createGain();
    // a little room: short feedback delay
    const delay = ctx.createDelay();
    const fb = ctx.createGain();
    const wet = ctx.createGain();
    delay.delayTime.value = 0.23;
    fb.gain.value = 0.28;
    wet.gain.value = 0.22;
    master.connect(ctx.destination);
    master.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(ctx.destination);
  }
  await ctx.resume();
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.8);
  playing = true;
  loop();
}

function stop() {
  playing = false;
  clearTimeout(timer);
  if (!ctx) return;
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
  setTimeout(() => !playing && ctx.suspend(), 600);
}

function setUi(on) {
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'Turn music off' : 'Play Christmas music');
}

let wanted = true;
try { wanted = localStorage.getItem(KEY) !== 'off'; } catch {}
setUi(wanted);

// A small hint next to the button until the visitor has used it once.
const hint = document.getElementById('music-hint');
let hintSeen = false;
try { hintSeen = localStorage.getItem(KEY + '.hint') === 'seen'; } catch {}
if (hintSeen || !wanted) hint.hidden = true;
const hideHint = () => {
  hint.classList.add('is-gone');
  setTimeout(() => (hint.hidden = true), 400);
  try { localStorage.setItem(KEY + '.hint', 'seen'); } catch {}
};

btn.addEventListener('click', () => {
  hideHint();
  wanted = btn.getAttribute('aria-pressed') !== 'true';
  wanted ? play() : stop();
  setUi(wanted);
  try { localStorage.setItem(KEY, wanted ? 'on' : 'off'); } catch {}
});

// Browsers only allow sound after a user gesture, so music that is "on" starts
// with the first click, tap or key press anywhere on the page.
const first = (e) => {
  if (e.target.closest?.('#music')) return;
  removeEventListener('pointerdown', first, true);
  removeEventListener('keydown', first, true);
  if (wanted && !playing) play();
};
addEventListener('pointerdown', first, true);
addEventListener('keydown', first, true);
