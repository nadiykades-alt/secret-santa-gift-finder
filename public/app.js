// Client: quiz -> POST /api/search -> machine animation -> cards.
// Every product fact rendered here comes from the server's verified records.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const form = $('#quiz-form');
const summary = $('#summary');
const scene = $('#scene');
const status = $('#scene-status');
const results = $('#results');
const minInput = $('#budget-min');
const maxInput = $('#budget-max');
const minRange = $('#range-min');
const maxRange = $('#range-max');
const range2 = $('#range2');
const stampValue = $('#stamp-value');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const PAGE = 6; // cards added per "Show more" click

const LABELS = {
  relationship: { colleague: 'A colleague', friend: 'A friend', family: 'A family member' },
  moods: { funny: 'Funny', aesthetic: 'Aesthetic', cosy: 'Cosy', play: 'Play', christmas: 'Christmas' },
  recipient: { woman: 'A woman', man: 'A man', kid: 'A kid', anyone: 'Anyone' },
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
  const d = new Date(iso);
  const sameDay = dayFmt.format(d) === dayFmt.format(new Date());
  return `Offer checked ${sameDay ? 'today' : dayFmt.format(d)} at ${timeFmt.format(d)}`;
}

// ---------- budget range: two fields, one two-thumb slider and the stamp stay in sync ----------
const toNum = (v) => Number(String(v).replace(',', '.'));
const GAP = 5; // the range is always at least €5 wide
function paintRange() {
  range2.style.setProperty('--a', `${minRange.value}%`);
  range2.style.setProperty('--b', `${maxRange.value}%`);
  stampValue.textContent = `€${Math.round(toNum(minInput.value) || 0)}–${Math.round(toNum(maxInput.value) || 0)}`;
}
minRange.addEventListener('input', () => {
  if (+minRange.value > +maxRange.value - GAP) minRange.value = +maxRange.value - GAP;
  minInput.value = minRange.value;
  $('#budget-error').hidden = true;
  paintRange();
});
maxRange.addEventListener('input', () => {
  if (+maxRange.value < +minRange.value + GAP) maxRange.value = +minRange.value + GAP;
  if (+maxRange.value < 10) maxRange.value = 10;
  maxInput.value = maxRange.value;
  $('#budget-error').hidden = true;
  paintRange();
});
for (const [input, range] of [[minInput, minRange], [maxInput, maxRange]]) {
  input.addEventListener('input', () => {
    const n = toNum(input.value);
    if (Number.isFinite(n)) range.value = Math.min(100, Math.max(0, Math.round(n)));
    $('#budget-error').hidden = true;
    paintRange();
  });
}
paintRange();

$$('input[name="moods"]').forEach((i) => i.addEventListener('change', () => ($('#moods-error').hidden = true)));

// ---------- answers ----------
function readAnswers() {
  const fd = new FormData(form);
  return {
    relationship: fd.get('relationship'),
    moods: fd.getAll('moods'),
    recipient: fd.get('recipient') || 'anyone',
    budgetMin: toNum(fd.get('budgetMin')),
    budgetMax: toNum(fd.get('budgetMax')),
  };
}
function validate(a) {
  let ok = true;
  $('#moods-error').hidden = a.moods.length > 0;
  if (!a.moods.length) ok = false;
  const budgetOk =
    Number.isFinite(a.budgetMin) && Number.isFinite(a.budgetMax) && a.budgetMin >= 0 && a.budgetMax <= 100 && a.budgetMax >= 10 && a.budgetMax - a.budgetMin >= GAP;
  $('#budget-error').hidden = budgetOk;
  if (!budgetOk) ok = false;
  return ok;
}
function showSummary(a) {
  const dl = $('#summary-list');
  dl.replaceChildren();
  const rows = [
    ['For', LABELS.relationship[a.relationship]],
    ['Kind', a.moods.map((m) => LABELS.moods[m]).join(' + ')],
    ['Suits', LABELS.recipient[a.recipient]],
    ['Budget', fmtRange(a.budgetMin, a.budgetMax)],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  }
  form.hidden = true;
  summary.hidden = false;
}
function editAnswers() {
  summary.hidden = true;
  form.hidden = false;
  $('#quiz').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  form.querySelector('input:checked')?.focus({ preventScroll: true });
}
$('#edit-answers').addEventListener('click', editAnswers);
results.addEventListener('click', (e) => e.target.closest('[data-edit]') && editAnswers());

// ---------- machine states ----------
let lineTimer = null;
function startMachine() {
  scene.classList.remove('is-delivering', 'has-parcel');
  scene.classList.add('is-working');
  let i = 0;
  status.textContent = WAIT_LINES[0];
  clearInterval(lineTimer);
  lineTimer = setInterval(() => {
    i = Math.min(i + 1, WAIT_LINES.length - 1);
    status.textContent = WAIT_LINES[i];
    if (i === WAIT_LINES.length - 1) clearInterval(lineTimer);
  }, 2600);
}
function stopMachine(line, { deliver = false } = {}) {
  clearInterval(lineTimer);
  scene.classList.remove('is-working');
  status.textContent = line;
  if (deliver) {
    if (reduceMotion.matches) scene.classList.add('has-parcel');
    else {
      scene.classList.add('is-delivering');
      setTimeout(() => scene.classList.replace('is-delivering', 'has-parcel'), 1150);
    }
  }
}

// ---------- rendering ----------
const PLACEHOLDER = `<svg viewBox="0 0 80 80" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="14" y="30" width="52" height="38"/><rect x="10" y="22" width="60" height="10"/><path d="M40 22v46M40 22c-8-14-20-8-10 0M40 22c8-14 20-8 10 0"/></g></svg>`;

function giftCard(card, index, { numbered = false } = {}) {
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
  $('.gift__no', li).textContent = numbered ? String(index + 1) : '';
  const shop = $('.gift__shop', li);
  shop.textContent = card.retailerName;
  if (card.amsterdamShop) {
    const ams = document.createElement('span');
    ams.className = 'gift__ams';
    ams.textContent = 'Amsterdam shop';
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
  av.textContent = card.availability === 'in_stock' ? 'In stock online' : 'Check availability';
  av.classList.add(card.availability === 'in_stock' ? 'gift__avail--in' : 'gift__avail--check');
  const a = $('.gift__link', li);
  a.href = card.url;
  a.textContent = `View at ${card.retailerName} ↗`;
  a.setAttribute('aria-label', `View ${card.name} at ${card.retailerName} (opens in a new tab)`);
  $('.gift__checked', li).textContent = checkedLabel(card.checkedAt);
  return li;
}

// "Show more": the rest of the verified gifts arrive in pages of six, as full photo cards.
let moreQueue = [];
let moreTarget = null;
const moreBtn = $('#show-more');
function updateMoreButton() {
  moreBtn.hidden = moreQueue.length === 0;
  const n = Math.min(PAGE, moreQueue.length);
  moreBtn.textContent = `Show ${n} more ${n === 1 ? 'gift' : 'gifts'} (${moreQueue.length} left)`;
}
function showMore() {
  if (moreTarget === $('#gifts-more')) {
    $('#more-title').hidden = false;
    moreTarget.hidden = false;
  }
  const start = moreTarget.children.length;
  moreQueue.splice(0, PAGE).forEach((c, i) => moreTarget.append(giftCard(c, start + i)));
  updateMoreButton();
}
moreBtn.addEventListener('click', showMore);

function renderCoverage(cov) {
  const box = $('#coverage');
  box.replaceChildren();
  const searched = cov.filter((c) => c.status === 'searched');
  const failed = cov.filter((c) => c.status === 'failed');
  const skipped = cov.filter((c) => c.status === 'not_configured');
  const line = (label, text) => {
    const p = document.createElement('p');
    const s = document.createElement('strong');
    s.textContent = label + ' ';
    p.append(s, text);
    box.append(p);
  };
  if (searched.length) line('Searched live:', searched.map((c) => `${c.name} (${c.eligible} in budget)`).join(' · '));
  if (failed.length) line('Couldn’t reach this time:', failed.map((c) => `${c.name}${c.message ? ` — ${c.message}` : ''}`).join(' · '));
  if (skipped.length) line('Not searched:', skipped.map((c) => `${c.name} — ${c.message}`).join(' · '));
}

function emptyBox(html) {
  const box = document.createElement('div');
  box.className = 'empty';
  box.innerHTML = html;
  const b = document.createElement('button');
  b.className = 'link-btn';
  b.dataset.edit = '';
  b.textContent = 'Edit answers';
  box.append(b);
  return box;
}

function render(data, answers) {
  const gifts = $('#gifts');
  const notice = $('#results-notice');
  gifts.replaceChildren();
  $('#gifts-more').replaceChildren();
  $('#gifts-more').hidden = true;
  $('#more-title').hidden = true;
  moreQueue = [];
  notice.hidden = true;
  notice.className = 'notice';
  results.querySelectorAll('.empty, .notice--demo').forEach((e) => e.remove());

  const title = $('#results-title');
  const sub = $('#results-sub');
  const forWhom = LABELS.relationship[answers.relationship].toLowerCase();
  const range = fmtRange(answers.budgetMin, answers.budgetMax);
  const widen = 'Try a wider budget or add another kind of gift.';

  if (data.status === 'error' || data.status === 'empty') {
    title.textContent = data.status === 'error' ? 'The shops didn’t answer.' : 'Nothing fit this time.';
    sub.textContent = '';
    gifts.after(
      emptyBox(
        data.status === 'error'
          ? '<p>None of the gift shops could be reached just now, so there is nothing I can vouch for. Try again in a minute.</p>'
          : `<p>I searched the shops below but found nothing special in stock between ${range}. ${widen}</p>`
      )
    );
    updateMoreButton();
    renderCoverage(data.coverage);
    return;
  }

  if (data.ranking.status === 'ranked') {
    const n = data.picks.length;
    title.textContent = n === 1 ? 'I found it!' : 'I’d wrap these.';
    sub.textContent =
      n < 3
        ? `Only ${n} ${n === 1 ? 'gift' : 'gifts'} made the cut for ${forWhom}, ${range}. ${widen}`
        : n < 5
          ? `${n} gifts that really made the cut for ${forWhom}, ${range}.`
          : `${n} gifts for ${forWhom}, ${range}.`;
    data.picks.forEach((c, i) => gifts.append(giftCard(c, i, { numbered: true })));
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
    notice.textContent = data.ranking.message;
    notice.hidden = false;
    all.slice(0, PAGE).forEach((c, i) => gifts.append(giftCard(c, i)));
    moreQueue = all.slice(PAGE);
    moreTarget = gifts;
  }
  if (data.demoData) {
    const d = document.createElement('p');
    d.className = 'notice notice--demo';
    d.textContent = 'Demo data: these products are local fixtures, not live shop results.';
    $('.results__head').after(d);
  }
  updateMoreButton();
  renderCoverage(data.coverage);
}

// ---------- submit ----------
let inFlight = null;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const answers = readAnswers();
  if (!validate(answers)) {
    (answers.moods.length ? minInput : form.querySelector('input[name="moods"]')).focus();
    return;
  }
  showSummary(answers);
  results.hidden = true;
  startMachine();
  if (matchMedia('(max-width: 920px)').matches) scene.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });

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
  } catch (err) {
    if (ctrl !== inFlight) return; // superseded by a newer search
    data = { status: 'error', coverage: [], picks: [], others: [], ranking: { status: 'skipped' } };
  } finally {
    clearTimeout(timer);
  }
  if (ctrl !== inFlight) return;

  const found = data.picks.length + (data.ranking?.status === 'ranked' ? 0 : data.others.length);
  const line =
    data.status === 'error'
      ? 'The shops aren’t answering. Try again in a minute.'
      : data.status === 'empty'
        ? 'The machine came up empty this time.'
        : data.ranking.status === 'ranked'
          ? data.picks.length === 1 ? 'I found it!' : 'I’d wrap these.'
          : `${found} verified ${found === 1 ? 'gift' : 'gifts'} to browse.`;
  stopMachine(line, { deliver: data.status === 'ok' });

  render(data, answers);
  results.hidden = false;
  results.classList.remove('is-revealing');
  void results.offsetWidth;
  results.classList.add('is-revealing');
  results.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  results.focus({ preventScroll: true });
});

// ---------- footer: what this server can do ----------
fetch('/api/config')
  .then((r) => r.json())
  .then((c) => {
    $('#foot-ranking').textContent = c.ranking.on
      ? `Gift picks are ranked by Claude (${c.ranking.model}) from verified shop data.`
      : 'AI ranking is off on this server; results are shown unranked.';
  })
  .catch(() => {});
