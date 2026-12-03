// Client: intro -> four question screens -> POST /api/search -> searching screen -> polaroid cards.
// Every product fact rendered here comes from the server's verified records.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const intro = $('#intro');
const form = $('#quiz');
const search = $('#search');
const results = $('#results');
const stepper = $('.stepper');
const minInput = $('#budget-min');
const maxInput = $('#budget-max');
const minRange = $('#range-min');
const maxRange = $('#range-max');
const range2 = $('#range2');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => reduceMotion.matches;
const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));

const STEPS = 4;
const PAGE = 8; // cards added each time the visitor reaches the end of the list

const LABELS = {
  relationship: { colleague: 'A colleague', friend: 'A friend', family: 'A family member' },
  moods: { funny: 'Funny', aesthetic: 'Aesthetic', cosy: 'Cozy', interior: 'Interior', fun: 'Fun', christmas: 'Christmas', play: 'Fun', creative: 'Fun' },
  recipient: { woman: 'A woman', man: 'A man', anyone: 'Anyone' },
};
const WAIT_LINES = [
  'Checking the gift shops…',
  'Something funny, something lovely…',
  'Reading the price tags…',
  'Wait, this one’s good.',
  'Wrapping up the shortlist…',
];

const euro = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
const fmtEuro = (n) => euro.format(n).replace(',00', ',–').replace(/\s/g, ' ');
const shortEuro = (n) => (Number.isInteger(n) ? `€${n}` : fmtEuro(n));
const fmtRange = (a, b) => `${shortEuro(a)}–${shortEuro(b)}`;
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' });
function checkedLabel(iso) {
  if (!iso) return '';
  // Manual checks carry only a date (YYYY-MM-DD): show the day, never an invented time.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(dateOnly ? iso + 'T12:00:00' : iso);
  const sameDay = dayFmt.format(d) === dayFmt.format(new Date());
  const day = sameDay ? 'today' : dayFmt.format(d);
  return dateOnly ? `Price and stock checked ${day}` : `Price and stock checked ${day} at ${timeFmt.format(d)}`;
}

// ---------- screens ----------
function show(screen) {
  for (const s of [intro, form, search, results]) s.hidden = s !== screen;
  document.body.dataset.screen = screen.id;
  $('#brand').hidden = screen === intro;
  window.scrollTo(0, 0);
}

// ---------- intro: the red bead arch ----------
const beads = $('#beads');
const arch = $('#arch');
function drawBeads() {
  const W = arch.offsetWidth;
  const H = arch.offsetHeight;
  if (!W || !H) return;
  const R = W / 2;
  const d = Math.max(22, Math.min(63, W * 0.0586)); // bead size, as on the board (63px on a 1075px arch)
  const straight = Math.max(0, H - R);
  const L = straight * 2 + Math.PI * R;
  const n = Math.floor(L / (d * 1.04));
  const step = L / n;
  const r = d / 2;
  let out = '';
  for (let i = 0; i <= n; i++) {
    const s = i * step;
    let x, y;
    if (s <= straight) [x, y] = [0, H - s];
    else if (s <= straight + Math.PI * R) {
      const a = Math.PI - (s - straight) / R;
      [x, y] = [R + R * Math.cos(a), R - R * Math.sin(a)];
    } else [x, y] = [W, R + (s - straight - Math.PI * R)];
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" style="--n:${i}"/>`;
  }
  beads.setAttribute('viewBox', `0 0 ${W} ${H}`);
  beads.innerHTML = out;
}
let resizeRaf = 0;
addEventListener('resize', () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => !intro.hidden && drawBeads());
});
drawBeads();
document.fonts?.ready.then(drawBeads);

// a slow glint runs round the beads every few seconds
setInterval(() => {
  if (intro.hidden || calm() || intro.classList.contains('is-opening')) return;
  beads.classList.remove('is-glinting');
  void beads.offsetWidth;
  beads.classList.add('is-glinting');
}, 7000);

$('#start').addEventListener('click', async () => {
  intro.classList.add('is-opening');
  await wait(900);
  show(form);
  intro.classList.remove('is-opening');
  goTo(1, { first: true });
});
$('#brand').addEventListener('click', () => {
  inFlight?.abort();
  show(intro);
  drawBeads();
  // replay the entrance
  intro.style.animation = 'none';
  $$('.arch, .deco, .arch__inner > *', intro).forEach((el) => {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  });
  intro.style.animation = '';
});

// ---------- questions ----------
let current = 1;
let reached = 1;
const stepEl = (n) => $(`.step[data-step="${n}"]`);

function answered(n) {
  if (n === 1) return !!form.elements.relationship.value;
  if (n === 2) return $$('input[name="moods"]:checked').length > 0;
  if (n === 3) return !!form.elements.recipient.value;
  return true;
}

function paintStepper() {
  $('#prev span').textContent = current === 1 ? 'Start' : 'Back';
  $('#next').hidden = current === STEPS;
  $('#next').disabled = !answered(current);
}

async function goTo(n, { first = false } = {}) {
  n = Math.max(1, Math.min(STEPS, n));
  const from = stepEl(current);
  if (!first && n !== current && !from.hidden) {
    from.classList.add('is-out');
    await wait(260);
    from.classList.remove('is-out');
  }
  $$('.step').forEach((s) => {
    s.hidden = +s.dataset.step !== n;
    s.classList.remove('is-in');
  });
  current = n;
  reached = Math.max(reached, n);
  const el = stepEl(n);
  $('.step__text', el).append(stepper);
  $('.step__text', el).prepend($('#prev'));
  void el.offsetWidth;
  el.classList.add('is-in');
  $('#step-error').hidden = true;
  paintStepper();
  window.scrollTo(0, 0);
  $('.step__q', el).focus({ preventScroll: true });
}

$('#prev').addEventListener('click', () => (current === 1 ? $('#brand').click() : goTo(current - 1)));
$('#next').addEventListener('click', () => {
  if (!answered(current)) return;
  goTo(current + 1);
});

// single-answer questions move on by themselves after a click or tap (not while arrowing through options)
let pointerAt = 0;
form.addEventListener('pointerdown', () => (pointerAt = Date.now()), true);
form.addEventListener('change', (e) => {
  paintStepper();
  const t = e.target;
  if (t.type === 'radio' && Date.now() - pointerAt < 1500 && +t.closest('.step').dataset.step === current) {
    setTimeout(() => current < STEPS && goTo(current + 1), calm() ? 0 : 380);
  }
});
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.type === 'radio') {
    e.preventDefault();
    if (answered(current)) goTo(current + 1);
  }
  if (e.key === 'Enter' && e.target.type === 'checkbox') {
    e.preventDefault();
    e.target.checked = !e.target.checked;
    paintStepper();
  }
});

// ---------- budget: two fields and a two-thumb slider stay in sync ----------
const toNum = (v) => Number(String(v).replace(',', '.'));
const GAP = 5; // the range is always at least €5 wide
const FLOOR = 10; // nothing under €10 is a proper present
const CAP = 200; // top of the budget slider
// The box grows with the number, so €200 fits as well as €15.
function fitBudget() {
  for (const i of [minInput, maxInput]) i.style.width = Math.max(2, String(i.value).length) + 0.3 + 'ch';
}
function paintRange() {
  fitBudget();
  const pct = (v) => `${((v - FLOOR) / (CAP - FLOOR)) * 100}%`;
  range2.style.setProperty('--a', pct(minRange.value));
  range2.style.setProperty('--b', pct(maxRange.value));
}
minRange.addEventListener('input', () => {
  if (+minRange.value > +maxRange.value - GAP) minRange.value = +maxRange.value - GAP;
  minInput.value = minRange.value;
  $('#budget-error').hidden = true;
  paintRange();
});
maxRange.addEventListener('input', () => {
  if (+maxRange.value < +minRange.value + GAP) maxRange.value = +minRange.value + GAP;
  if (+maxRange.value < FLOOR + GAP) maxRange.value = FLOOR + GAP;
  maxInput.value = maxRange.value;
  $('#budget-error').hidden = true;
  paintRange();
});
for (const [input, range] of [[minInput, minRange], [maxInput, maxRange]]) {
  input.addEventListener('input', () => {
    const n = toNum(input.value);
    if (Number.isFinite(n)) range.value = Math.min(CAP, Math.max(FLOOR, Math.round(n)));
    $('#budget-error').hidden = true;
    paintRange();
  });
}
paintRange();

// The budget starts from who the gift is for: family €75-200, everyone else €15-35.
// Once the visitor moves the budget themselves, changing the answer no longer resets it.
const DEFAULT_BUDGET = { family: [75, 200], other: [15, 35] };
let budgetTouched = false;
for (const el of [minRange, maxRange, minInput, maxInput]) el.addEventListener("input", (e) => { if (e.isTrusted) budgetTouched = true; });
for (const radio of form.querySelectorAll("input[name=relationship]")) {
  radio.addEventListener("change", () => {
    if (budgetTouched) return;
    const [lo, hi] = DEFAULT_BUDGET[radio.value] || DEFAULT_BUDGET.other;
    minRange.value = minInput.value = lo;
    maxRange.value = maxInput.value = hi;
    paintRange();
  });
}

// ---------- answers ----------
function readAnswers() {
  const fd = new FormData(form);
  return {
    relationship: fd.get('relationship') || 'friend',
    // Play and Creative were merged into Fun; older values are mapped the same way on the server.
    moods: [...new Set(fd.getAll('moods').map((m) => ({ play: 'fun', creative: 'fun' })[m] || m))],
    recipient: fd.get('recipient') || 'anyone',
    budgetMin: toNum(fd.get('budgetMin')),
    budgetMax: toNum(fd.get('budgetMax')),
  };
}
function budgetOk(a) {
  return Number.isFinite(a.budgetMin) && Number.isFinite(a.budgetMax) && a.budgetMin >= FLOOR && a.budgetMax <= CAP && a.budgetMax - a.budgetMin >= GAP;
}

// ---------- searching screen ----------
let lineTimer = null;
function startSearching() {
  show(search);
  search.classList.remove('is-in');
  void search.offsetWidth;
  search.classList.add('is-in');
  const status = $('#search-status');
  let i = 0;
  status.textContent = WAIT_LINES[0];
  clearInterval(lineTimer);
  lineTimer = setInterval(() => {
    i = Math.min(i + 1, WAIT_LINES.length - 1);
    status.textContent = WAIT_LINES[i];
    status.classList.remove('is-new');
    void status.offsetWidth;
    status.classList.add('is-new');
    if (i === WAIT_LINES.length - 1) clearInterval(lineTimer);
  }, 2600);
}

// ---------- rendering ----------
const PLACEHOLDER = `<svg viewBox="0 0 80 80" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="30" width="52" height="38"/><rect x="10" y="22" width="60" height="10"/><path d="M40 22v46M40 22c-8-14-20-8-10 0M40 22c8-14 20-8 10 0"/></g></svg>`;
const EXT = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`;

function giftCard(card, index) {
  const li = $('#gift-tpl').content.firstElementChild.cloneNode(true);
  li.style.setProperty('--i', index % PAGE);
  const img = $('.gift__img', li);
  if (card.image) {
    const el = document.createElement('img');
    el.src = card.image;
    el.alt = card.name;
    el.loading = 'lazy';
    el.referrerPolicy = 'no-referrer';
    el.onerror = () => (img.innerHTML = PLACEHOLDER);
    img.append(el);
  } else img.innerHTML = PLACEHOLDER;
  const shop = $('.gift__shop', li);
  shop.textContent = card.retailerName;
  const f = card.fulfilment || {};
  if (f.amsterdamStore) {
    // A label only: it never claims the item is in stock in that store.
    const ams = document.createElement('span');
    ams.className = 'gift__ams';
    ams.textContent = 'Amsterdam Store';
    shop.append(ams);
  }
  const nameEl = $('.gift__name', li);
  nameEl.textContent = card.name + (card.variant ? ` (${card.variant})` : '');
  nameEl.title = nameEl.textContent;
  if (card.reason) {
    $('.gift__why', li).hidden = false;
    $('.gift__why-text', li).textContent = card.reason;
  }
  $('.gift__price', li).textContent = fmtEuro(card.price);
  const av = $('.gift__avail', li);
  av.textContent = card.availability === 'in_stock' ? 'In stock online' : card.availability === 'orderable' ? 'Orderable online' : 'Check availability';
  // How to get it: delivery terms come first; store stock and pickup only when the shop confirmed them.
  const how = [f.delivery?.text ? 'NL delivery: ' + f.delivery.text.replace(/^./, (c) => c.toLowerCase()) : null, f.storeStock ? 'In stock at ' + f.storeStock : null, f.pickup ? 'Pickup available' : null].filter(Boolean);
  $('.gift__how', li).textContent = how.join('. ');
  $('.gift__how', li).hidden = !how.length;
  av.classList.add(card.availability === 'in_stock' ? 'gift__avail--in' : 'gift__avail--check');
  const a = $('.gift__link', li);
  a.href = card.url;
  a.innerHTML = `<span></span>${EXT}`;
  a.firstChild.textContent = 'View on website';
  a.setAttribute('aria-label', `View ${card.name} at ${card.retailerName} (opens in a new tab)`);
  $('.gift__checked', li).textContent = checkedLabel(card.checkedAt);
  return li;
}

// The rest of the checked gifts: "Show more" adds eight at a time, as often as the visitor likes, until none are left.
let moreQueue = [];
let moreTarget = null;
const moreBtn = $('#show-more');
function updateMoreButton() {
  moreBtn.hidden = moreQueue.length === 0;
  const n = Math.min(PAGE, moreQueue.length);
  moreBtn.textContent = `Show more (${moreQueue.length} more ${moreQueue.length === 1 ? 'gift' : 'gifts'})`;
}
function showMore() {
  if (moreTarget === $('#gifts-more')) {
    $('#more-title').hidden = false;
    moreTarget.hidden = false;
  }
  const start = moreTarget.children.length;
  moreQueue.splice(0, PAGE).forEach((c, i) => {
    const li = giftCard(c, start + i);
    li.classList.add('is-added');
    moreTarget.append(li);
  });
  updateMoreButton();
}
moreBtn.addEventListener('click', showMore);


function emptyBox(html) {
  const box = document.createElement('div');
  box.className = 'empty';
  box.innerHTML = html + '<p>Change the filters, or start a new search.</p>';
  return box;
}

// ---------- filters (top right of the results) ----------
// "Where to buy" filters the cards already found. Kind of gift and budget ask the shops again.
const filters = $('#filters');
const fMin = $('#f-min');
const fMax = $('#f-max');
let lastData = null;
const whereFilter = () => $('input[name=f-where]:checked')?.value || 'all';
const hasStore = (c) => !!c.fulfilment?.amsterdamStore;

function paintFilterRange() {
  const pct = (v) => `${((v - FLOOR) / (CAP - FLOOR)) * 100}%`;
  $('#f-range2').style.setProperty('--a', pct(fMin.value));
  $('#f-range2').style.setProperty('--b', pct(fMax.value));
  $('#f-range-text').textContent = fmtRange(+fMin.value, +fMax.value);
}
function syncFilters(answers) {
  const box = $('#f-kinds');
  box.replaceChildren();
  for (const m of ['funny', 'aesthetic', 'cosy', 'interior', 'fun', 'christmas']) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" value="${m}"><span>${LABELS.moods[m]}</span>`;
    l.firstChild.checked = answers.moods.includes(m);
    box.append(l);
  }
  fMin.value = answers.budgetMin;
  fMax.value = answers.budgetMax;
  paintFilterRange();
  filters.open = false; // it opens over the cards, so it starts closed
}
let filterTimer = null;
function filtersChanged() {
  const moods = $$('#f-kinds input:checked').map((i) => i.value);
  clearTimeout(filterTimer);
  if (!moods.length) {
    $('#f-status').textContent = 'Keep at least one kind of gift.';
    return;
  }
  $('#f-status').textContent = 'Updating…';
  filterTimer = setTimeout(() => refresh({ ...lastAnswers, moods, budgetMin: +fMin.value, budgetMax: +fMax.value }), 500);
}
$('#f-kinds').addEventListener('change', filtersChanged);
fMin.addEventListener('input', () => {
  if (+fMin.value > +fMax.value - GAP) fMin.value = +fMax.value - GAP;
  paintFilterRange();
  filtersChanged();
});
fMax.addEventListener('input', () => {
  if (+fMax.value < +fMin.value + GAP) fMax.value = +fMin.value + GAP;
  if (+fMax.value < FLOOR + GAP) fMax.value = FLOOR + GAP;
  paintFilterRange();
  filtersChanged();
});
for (const r of $$('input[name=f-where]')) r.addEventListener('change', () => lastData && render(lastData, lastAnswers, { keepFilters: true }));

// A quiet search: the cards stay on screen, dimmed, until the new ones arrive.
async function refresh(answers) {
  lastAnswers = answers;
  inFlight?.abort();
  const ctrl = (inFlight = new AbortController());
  results.classList.add('is-updating');
  let data;
  try {
    const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(answers), signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch {
    if (ctrl !== inFlight) return;
    data = { status: 'error', coverage: [], picks: [], others: [], ranking: { status: 'skipped' } };
  }
  if (ctrl !== inFlight) return;
  results.classList.remove('is-updating');
  $('#f-status').textContent = '';
  render(data, answers, { keepFilters: true });
}

function render(data, answers, { keepFilters = false } = {}) {
  lastData = data;
  if (!keepFilters) {
    syncFilters(answers);
    $('input[name=f-where][value=all]').checked = true;
  }
  // "Where to buy": the same cards, in the same order, kept or left out by the shop's Amsterdam store.
  const where = whereFilter();
  if (where !== 'all' && data.status === 'ok') {
    const keep = (c) => (where === 'store' ? hasStore(c) : !hasStore(c));
    const all = [...data.picks, ...data.others].filter(keep);
    data = { ...data, picks: all.slice(0, PAGE), others: all.slice(PAGE) };
    if (!all.length) data = { ...data, status: 'empty', whereEmpty: where };
  }
  const gifts = $('#gifts');
  const notice = $('#results-notice');
  gifts.replaceChildren();
  $('#gifts-more').replaceChildren();
  $('#gifts-more').hidden = true;
  $('#more-title').hidden = true;
  moreQueue = [];
  notice.hidden = true;
  results.querySelectorAll('.empty, .notice--demo').forEach((e) => e.remove());

  const title = $('#results-title');
  const sub = $('#results-sub');
  const forWhom = LABELS.relationship[answers.relationship].toLowerCase();
  const range = fmtRange(answers.budgetMin, answers.budgetMax);
  const widen = 'Try a wider budget or add another kind of gift.';
  $('#results-kicker').textContent = `${answers.moods.map((m) => LABELS.moods[m]).join(' | ')} | ${range}`;

  if (data.status === 'error' || data.status === 'empty') {
    title.textContent = data.status === 'error' ? 'The shops didn’t answer.' : 'Nothing fit this time.';
    sub.textContent = '';
    gifts.after(
      emptyBox(
        data.status === 'error'
          ? '<p>None of the gift shops could be reached just now, so there is nothing I can vouch for. Try again in a minute.</p>'
          : data.whereEmpty
            ? `<p>No gift here ${data.whereEmpty === 'store' ? 'comes from a shop with an Amsterdam store' : 'is online only'}, ${range}. Set “Where to buy” to Anywhere to see them all.</p>`
            : `<p>I searched the shops below but found nothing special in stock between ${range}. ${widen}</p>`
      )
    );
    updateMoreButton();
    return;
  }

  if (data.picks.length) {
    const n = data.picks.length;
    title.textContent = n === 1 ? 'I found it!' : 'I’d wrap these.';
    sub.textContent =
      n < 3
        ? `Only ${n} ${n === 1 ? 'gift' : 'gifts'} made the cut for ${forWhom}, ${range}. ${widen}`
        : n < 8
          ? `${n} gifts that really made the cut for ${forWhom}, ${range}.`
          : `${n} gifts for ${forWhom}, ${range}.`;
    data.picks.forEach((c, i) => gifts.append(giftCard(c, i)));
    moreQueue = [...data.others];
    moreTarget = $('#gifts-more');
  } else {
    // ranking unavailable: browse every verified gift, six at a time
    const all = data.others;
    title.textContent = 'Verified gifts to browse.';
    sub.textContent =
      all.length < 3
        ? `Only ${all.length} ${all.length === 1 ? 'gift' : 'gifts'} in stock between ${range}. ${widen}`
        : `${all.length} gifts in stock or orderable, ${range}.`;
    all.slice(0, PAGE).forEach((c, i) => gifts.append(giftCard(c, i)));
    moreQueue = all.slice(PAGE);
    moreTarget = gifts;
  }
  if (data.demoData) {
    const d = document.createElement('p');
    d.className = 'notice notice--demo';
    d.textContent = 'Demo data: these products are local fixtures, not live shop results.';
    $('.results__head').append(d);
  }
  updateMoreButton();
}

// ---------- submit ----------
let inFlight = null;
let lastAnswers = null;

async function runSearch(answers) {
  lastAnswers = answers;
  startSearching();
  inFlight?.abort();
  const ctrl = (inFlight = new AbortController());
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  let data;
  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(answers),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch {
    if (ctrl !== inFlight || search.hidden) return; // superseded, or the visitor left the search
    data = { status: 'error', coverage: [], picks: [], others: [], ranking: { status: 'skipped' } };
  } finally {
    clearTimeout(timer);
    clearInterval(lineTimer);
  }
  if (ctrl !== inFlight || search.hidden) return;

  render(data, answers);
  show(results);
  results.classList.remove('is-revealing');
  void results.offsetWidth;
  results.classList.add('is-revealing');
  results.focus({ preventScroll: true });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const answers = readAnswers();
  if (!answers.moods.length) {
    goTo(2);
    $('#step-error').textContent = 'Pick at least one kind of gift.';
    $('#step-error').hidden = false;
    return;
  }
  if (!budgetOk(answers)) {
    $('#budget-error').hidden = false;
    minInput.focus();
    return;
  }
  runSearch(answers);
});

$('#again').addEventListener('click', () => $('#brand').click());

// ---------- footer: what this server can do ----------

// The filter panel lies over the cards: a click outside it or Escape closes it.
document.addEventListener('click', (e) => {
  if (filters.open && !filters.contains(e.target)) filters.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && filters.open) {
    filters.open = false;
    $('.filters__summary').focus();
  }
});
