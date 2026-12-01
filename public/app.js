// Client: quiz -> POST /api/search -> machine animation -> cards.
// Every product fact rendered here comes from the server's verified records.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const form = $('#quiz-form');
const summary = $('#summary');
const scene = $('#scene');
const status = $('#scene-status');
const results = $('#results');
const budgetInput = $('#budget');
const budgetRange = $('#budget-range');
const stampValue = $('#stamp-value');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const LABELS = {
  relationship: { colleague: 'A colleague', friend: 'A friend', family: 'A family member' },
  moods: { funny: 'Funny', beautiful: 'Beautiful', unexpected: 'Unexpected', cosy: 'Cosy & sensory' },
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
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Amsterdam' });
function checkedLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = dayFmt.format(d) === dayFmt.format(new Date());
  return `Offer checked ${sameDay ? 'today' : dayFmt.format(d)} at ${timeFmt.format(d)}`;
}

// ---------- budget: number field, steppers, slider and the stamp stay in sync ----------
function setBudget(v, { fromRange = false } = {}) {
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) return;
  const clamped = Math.min(100, Math.max(10, n));
  if (!fromRange) budgetRange.value = Math.round(clamped);
  stampValue.textContent = `€${Math.round(clamped)}`;
}
budgetInput.addEventListener('input', () => setBudget(budgetInput.value));
budgetInput.addEventListener('blur', () => {
  const n = Number(String(budgetInput.value).replace(',', '.'));
  if (Number.isFinite(n) && budgetInput.value !== '') budgetInput.value = Math.min(100, Math.max(10, Math.round(n * 100) / 100));
  setBudget(budgetInput.value);
});
budgetRange.addEventListener('input', () => {
  budgetInput.value = budgetRange.value;
  setBudget(budgetRange.value, { fromRange: true });
  $('#budget-error').hidden = true;
});
$$('.budget__step').forEach((b) =>
  b.addEventListener('click', () => {
    const cur = Number(String(budgetInput.value).replace(',', '.')) || 25;
    const next = Math.min(100, Math.max(10, Math.round(cur + Number(b.dataset.step))));
    budgetInput.value = next;
    setBudget(next);
    $('#budget-error').hidden = true;
  })
);
$$('input[name="moods"]').forEach((i) => i.addEventListener('change', () => ($('#moods-error').hidden = true)));

// ---------- answers ----------
function readAnswers() {
  const fd = new FormData(form);
  return {
    relationship: fd.get('relationship'),
    moods: fd.getAll('moods'),
    recipient: fd.get('recipient') || 'anyone',
    budget: Number(String(fd.get('budget')).replace(',', '.')),
  };
}
function validate(a) {
  let ok = true;
  $('#moods-error').hidden = a.moods.length > 0;
  if (!a.moods.length) ok = false;
  const budgetOk = Number.isFinite(a.budget) && a.budget >= 10 && a.budget <= 100;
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
    ['Budget', `Up to ${fmtEuro(a.budget)}`],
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

function giftCard(card, index) {
  const li = $('#gift-tpl').content.firstElementChild.cloneNode(true);
  li.style.setProperty('--i', index);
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
  $('.gift__no', li).textContent = card.reason ? String(index + 1) : '';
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

function moreRow(card) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = card.url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = card.name;
  const p = document.createElement('span');
  p.className = 'm-price';
  p.textContent = fmtEuro(card.price);
  const m = document.createElement('span');
  m.className = 'm-meta';
  m.textContent = `${card.retailerName} · ${card.availability === 'in_stock' ? 'In stock online' : 'Check availability'} · ${checkedLabel(card.checkedAt)}`;
  li.append(a, p, m);
  return li;
}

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
  if (searched.length)
    line('Searched live:', searched.map((c) => `${c.name} (${c.eligible} in budget)`).join(' · '));
  if (failed.length) line('Couldn’t reach this time:', failed.map((c) => `${c.name}${c.message ? ` — ${c.message}` : ''}`).join(' · '));
  if (skipped.length) line('Not searched:', skipped.map((c) => `${c.name} — ${c.message}`).join(' · '));
}

function render(data, answers) {
  const gifts = $('#gifts');
  const more = $('#more');
  const notice = $('#results-notice');
  gifts.replaceChildren();
  $('#more-list').replaceChildren();
  more.hidden = true;
  notice.hidden = true;
  notice.className = 'notice';
  results.querySelector('.empty')?.remove();

  const title = $('#results-title');
  const sub = $('#results-sub');
  const forWhom = LABELS.relationship[answers.relationship].toLowerCase();
  const n = data.picks.length;

  if (data.status === 'error' || data.status === 'empty') {
    title.textContent = data.status === 'error' ? 'The shops didn’t answer.' : 'Nothing fit this time.';
    sub.textContent = '';
    const box = document.createElement('div');
    box.className = 'empty';
    box.innerHTML =
      data.status === 'error'
        ? '<p>None of the gift shops could be reached just now, so there is nothing I can vouch for. Try again in a minute.</p>'
        : `<p>I searched the shops below but found nothing in stock under ${fmtEuro(answers.budget)} that fits. A higher budget or one more kind of gift usually helps.</p>`;
    const b = document.createElement('button');
    b.className = 'link-btn';
    b.dataset.edit = '';
    b.textContent = 'Edit answers';
    box.append(b);
    gifts.after(box);
    renderCoverage(data.coverage);
    return;
  }

  if (data.ranking.status === 'ranked') {
    title.textContent = n === 1 ? 'I found it!' : 'I’d wrap these.';
    sub.textContent =
      n < 5
        ? `Only ${n} ${n === 1 ? 'gift fits' : 'gifts fit'} everything for ${forWhom}, up to ${fmtEuro(answers.budget)}. Edit your answers to widen the search.`
        : `${n} gifts for ${forWhom}, up to ${fmtEuro(answers.budget)} each.`;
    data.picks.forEach((c, i) => gifts.append(giftCard(c, i)));
    if (data.others.length) {
      more.hidden = false;
      $('#more-summary').textContent = `More verified gifts in budget (${data.others.length})`;
      data.others.forEach((c) => $('#more-list').append(moreRow(c)));
    }
  } else {
    // ranking unavailable: let people browse every verified gift
    const all = data.others;
    title.textContent = 'Verified gifts to browse.';
    sub.textContent = `${all.length} ${all.length === 1 ? 'gift' : 'gifts'} in stock or orderable, up to ${fmtEuro(answers.budget)}.`;
    notice.textContent = data.ranking.message;
    notice.hidden = false;
    all.slice(0, 12).forEach((c, i) => gifts.append(giftCard(c, i)));
    if (all.length > 12) {
      more.hidden = false;
      $('#more-summary').textContent = `${all.length - 12} more verified gifts`;
      all.slice(12).forEach((c) => $('#more-list').append(moreRow(c)));
    }
  }
  if (data.demoData) {
    const d = document.createElement('p');
    d.className = 'notice notice--demo';
    d.textContent = 'Demo data: these products are local fixtures, not live shop results.';
    $('.results__head').after(d);
  }
  renderCoverage(data.coverage);
}

// ---------- submit ----------
let inFlight = null;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const answers = readAnswers();
  if (!validate(answers)) {
    (answers.moods.length ? budgetInput : form.querySelector('input[name="moods"]')).focus();
    return;
  }
  setBudget(answers.budget);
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
