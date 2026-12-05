import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import { PROFILE_FIELDS, type DerivedRequest, type DerivedResponse, type EncryptedResponse } from './contract.js';
import { classifyField, detect } from './classify.js';
import { ageYears, derive, emi, features, type Profile } from './compute.js';
import { createSession, getHE } from './he.js';
import { riskLabel } from './scoring.js';
import { COMPUTATIONS, plan, type Decision } from './planner.js';
import { EgressBlocked, HttpError, Offline, egressLog, net, onEgress, send, type EgressRecord } from './egress.js';
import { outbox } from './queue.js';
import { syntheticProfile } from './synthetic.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Kid = Node | string;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...kids);
  return el;
}

// ---------- profile form ----------
// Autofill tokens help people fill the form; the browser keeps autofill data locally, so they do not weaken the egress claim.
const AUTOCOMPLETE: Record<string, string> = { fullName: 'name', dob: 'bday', mobile: 'tel', email: 'email', pincode: 'postal-code' };
const form = $<HTMLFormElement>('profile');
const inputs = new Map<string, HTMLInputElement>();
const tags = new Map<string, HTMLElement>();
for (const f of PROFILE_FIELDS) {
  const input = h('input');
  input.id = `f-${f.key}`; input.name = f.key; input.setAttribute('autocomplete', AUTOCOMPLETE[f.key] ?? 'off'); input.spellcheck = false;
  input.type = f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : 'text';
  if (f.kind === 'number') { input.min = '0'; input.step = '1'; input.inputMode = 'numeric'; }
  const label = h('label', 'l', f.label); label.htmlFor = input.id;
  const tag = h('span', 'cls');
  tag.id = `t-${f.key}`;
  input.setAttribute('aria-describedby', tag.id);
  tags.set(f.key, tag); inputs.set(f.key, input);
  input.addEventListener('input', () => refreshTag(f.key));
  form.append(h('div', 'field', h('div', '', label, tag), input));
  refreshTag(f.key);
}
function refreshTag(key: string) {
  const c = classifyField(key, inputs.get(key)!.value);
  const t = tags.get(key)!;
  t.className = `cls ${c.sensitive ? 's' : 'p'}`;
  t.replaceChildren(c.sensitive ? 'sensitive' : 'public', h('span', 'sr', `: ${c.reason}`));
  t.title = c.reason;
}
const val = (k: string) => inputs.get(k)!.value.trim();

function loadSynthetic() {
  const p = syntheticProfile(Math.floor(Math.random() * 1e9));
  for (const [k, v] of Object.entries(p)) { inputs.get(k)!.value = v; refreshTag(k); }
}

const MAX_RUPEES = 1e9; // ₹100 crore a month: anything above is a typo, not a profile
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function readProfile(): { p: Profile } | { error: string; field: string } {
  const num = (k: string) => Number(val(k));
  const money = (k: string, min: number) => Number.isFinite(num(k)) && num(k) >= min && num(k) <= MAX_RUPEES && val(k) !== '';
  const dob = val('dob');
  // Compare as local calendar dates (YYYY-MM-DD strings sort as dates), so "tomorrow" is rejected in every timezone.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(new Date(dob).getTime()) || dob > localToday()) return { field: 'dob', error: 'Enter a valid date of birth in the past.' };
  const age = ageYears(dob, new Date());
  if (age < 18 || age > 100) return { field: 'dob', error: 'This pre-check is for applicants aged 18 to 100.' };
  if (!money('monthlyIncome', 1)) return { field: 'monthlyIncome', error: 'Enter your monthly income as a positive number of rupees.' };
  if (!money('monthlyDebt', 0)) return { field: 'monthlyDebt', error: 'Enter your monthly repayments in rupees (0 if none).' };
  if (!money('loanAmount', 1)) return { field: 'loanAmount', error: 'Enter the loan amount you want in rupees.' };
  const t = num('tenureMonths');
  if (!Number.isInteger(t) || t < 6 || t > 360) return { field: 'tenureMonths', error: 'Tenure must be a whole number of months from 6 to 360.' };
  return { p: { dob, monthlyIncome: num('monthlyIncome'), monthlyDebt: num('monthlyDebt'), loanAmount: num('loanAmount'), tenureMonths: t } };
}

function showFormError(field: string | null, msg: string) {
  const err = $('form-error');
  inputs.forEach((i, k) => { i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', `t-${k}`); });
  err.hidden = !msg; err.textContent = msg;
  if (!field) return;
  const i = inputs.get(field)!;
  i.setAttribute('aria-invalid', 'true');
  i.setAttribute('aria-describedby', `t-${field} form-error`);
  i.focus();
}

// ---------- evidence panel ----------
const log = $<HTMLOListElement>('log');
const bytes = (s: string) => { const n = new TextEncoder().encode(s).length; return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`; };
const CHIP: Record<EgressRecord['verdict'], (r: EgressRecord) => HTMLElement> = {
  sent: (r) => h('span', 'chip sent', `sent ${r.status}`),
  blocked: () => h('span', 'chip blocked', 'blocked, never sent'),
  'no-response': () => h('span', 'chip warn', 'sent, no response'),
};
function show(r: EgressRecord) {
  let body = r.body;
  try {
    const o = JSON.parse(r.body) as Record<string, unknown>;
    if (typeof o.ct === 'string' && o.ct.length > 200) o.ct = `${o.ct.slice(0, 64)}… (${o.ct.length.toLocaleString()} characters of ciphertext)`;
    body = JSON.stringify(o, null, 2);
  } catch { /* keep raw */ }
  const li = h('li', '', h('header', '', h('span', '', `${new Date(r.at).toLocaleTimeString()} POST ${r.endpoint} · ${bytes(r.body)}`), CHIP[r.verdict](r)), h('pre', '', body));
  if (r.errors.length) li.append(h('p', 'why', ...r.errors.map((e) => h('div', '', e))));
  log.prepend(li);
  refreshProof();
}
onEgress(show);

/**
 * Substring check of every sensitive value currently in the form against every plaintext body that left.
 * Ciphertext bodies are excluded: they are random base64, so short values would match by chance (false alarms),
 * and their content is checked structurally by the guard and the server instead.
 */
function refreshProof() {
  const el = $('proof');
  const out = egressLog.filter((r) => r.verdict !== 'blocked');
  const plain = out.filter((r) => r.endpoint !== '/api/encrypted');
  const blocked = egressLog.length - out.length;
  if (!egressLog.length) { el.className = 'proof'; el.textContent = 'Nothing has been sent yet.'; return; }
  const values = PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => val(f.key)).filter((v) => v.length >= 4);
  const leaked = values.filter((v) => plain.some((r) => r.body.includes(v)));
  el.className = `proof ${leaked.length ? 'bad' : 'ok'}`;
  el.textContent = `Checked ${values.length} sensitive profile values against ${plain.length} plaintext request(s): ${leaked.length} found.`
    + (out.length > plain.length ? ` ${out.length - plain.length} request(s) carried only ciphertext.` : '')
    + (blocked ? ` ${blocked} attempt(s) blocked before sending.` : '');
}

// ---------- the run ----------
let sessionP: ReturnType<typeof createSession> | undefined;
// offline: the request is queued and goes out on reconnect; error: the server answered with an error, nothing is queued.
let last: { p: Profile; req: DerivedRequest; resp: DerivedResponse; provisional: false | 'offline' | 'error' } | null = null;
let rows = new Map<string, { chip: HTMLElement; why: HTMLElement; out: HTMLElement }>();
const PROVISIONAL: DerivedResponse = { eligibility: 'review', rateLow: 11, rateHigh: 14 };
const CHIPS: Record<Decision['where'], [string, string]> = {
  LOCAL: ['local', 'this browser'], DENY: ['deny', 'not allowed'], REMOTE_ENCRYPTED: ['encrypted', 'server, encrypted'],
  REMOTE_DERIVED: ['derived', 'server, bands only'], REMOTE_PUBLIC: ['derived', 'server, public data'],
};
const setChip = (el: HTMLElement, w: Decision['where']) => { el.className = `chip ${CHIPS[w][0]}`; el.textContent = CHIPS[w][1]; };
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const runBtn = $<HTMLButtonElement>('run');
const planEl = $('plan');
const EMPTY_PLAN = [...planEl.childNodes];

async function run() {
  const r = readProfile();
  if ('error' in r) {
    showFormError(r.field, r.error);
    planEl.replaceChildren(...EMPTY_PLAN.map((n) => n.cloneNode(true))); $('result').replaceChildren(); last = null; // never leave a previous profile's result on screen
    return;
  }
  showFormError(null, '');
  last = null; // a flush answer for the previous profile must not paint into this run
  const { p } = r;
  rows = new Map();
  planEl.replaceChildren();
  const he = await getHE().then(() => true, (e) => { console.error('encrypted path unavailable:', e); return false; });
  const decisions = COMPUTATIONS.map((c) => ({ c, d: plan(c, { online: net.online, he }) }));
  for (const { c, d } of decisions) {
    const chip = h('span'), why = h('div', 'why', d.reason), out = h('div', 'out');
    setChip(chip, d.where);
    rows.set(c.id, { chip, why, out });
    planEl.append(h('div', 'row', h('b', '', c.title), h('div', '', chip), why, out));
  }
  const where = (id: string) => decisions.find((x) => x.c.id === id)!.d.where;

  const req = derive(p);
  let resp = PROVISIONAL, provisional: false | 'offline' | 'error' = 'offline';
  const el = rows.get('eligibility')!;
  if (where('eligibility') === 'REMOTE_DERIVED') {
    try { resp = await send<DerivedResponse>('/api/derived', req); provisional = false; }
    catch (e) {
      setChip(el.chip, 'LOCAL');
      if (e instanceof Offline) { el.why.textContent = 'The server did not respond: showing a provisional local estimate and queueing the bands-only request.'; outbox.push(req); }
      else { provisional = 'error'; el.why.textContent = `The server returned an error (${(e as Error).message}): showing a provisional local estimate.`; }
    }
  } else outbox.push(req); // planned offline: queue now, send on reconnect

  const rk = rows.get('risk-score')!;
  if (where('risk-score') === 'REMOTE_ENCRYPTED') {
    rk.out.textContent = 'Encrypting here and sending ciphertext…';
    try {
      sessionP ??= createSession();
      const s = await sessionP; // one key pair per page; awaiting the same promise means concurrent runs cannot mix keys
      const res = await send<EncryptedResponse>('/api/encrypted', s.encrypt(features(p)));
      const { contributions, score } = s.decrypt(res);
      const names = ['income', 'debt', 'loan', 'age', 'tenure'];
      rk.out.dataset.score = String(score);
      rk.out.textContent = `Risk ${score.toFixed(2)} (${riskLabel(score, res.thresholds)}), decrypted here. ` + contributions.map((c, i) => `${names[i]} ${c >= 0 ? '+' : ''}${c.toFixed(2)}`).join(' · ');
    } catch (e) {
      setChip(rk.chip, 'DENY');
      rk.out.textContent = '';
      rk.why.textContent = e instanceof Offline
        ? 'The server did not respond. This needs the server, so it waits; nothing was sent in the clear.'
        : `The encrypted request failed (${(e as Error).message}). Nothing was sent in the clear.`;
    }
  }

  const ids = (['pan', 'aadhaar', 'mobile', 'ifsc', 'email', 'pincode'] as const).map((k) => {
    const v = val(k).replace(/\s/g, '');
    return `${k} ${detect(val(k)).some((d) => d.id === k && d.match.replace(/\s/g, '') === v) ? 'ok' : 'invalid'}`;
  });
  rows.get('validate-ids')!.out.textContent = ids.join(' · ');

  const kyc = rows.get('kyc-lookup')!;
  const btn = h('button', 'btn', 'Try sending it anyway');
  const status = h('p', 'status');
  status.setAttribute('role', 'status');
  btn.type = 'button';
  btn.addEventListener('click', async () => {
    try { await send('/api/derived', { fullName: val('fullName'), pan: val('pan') }); status.textContent = 'Unexpected: the request was sent.'; }
    catch (e) { status.textContent = e instanceof EgressBlocked ? 'The egress guard refused it. See the blocked entry under "What left this browser".' : `Failed: ${(e as Error).message}`; }
  });
  kyc.out.append(btn, status);

  last = { p, req, resp, provisional };
  renderResult();
  refreshProof();
}

/** Writes everything that depends on the server's answer, so a later flush updates all of it consistently. */
function renderResult() {
  if (!last) return;
  const { p, resp, provisional } = last;
  const rate = (resp.rateLow + resp.rateHigh) / 2;
  const m = emi(p.loanAmount, rate, p.tenureMonths);
  const el = rows.get('eligibility'), em = rows.get('emi');
  if (el) {
    el.out.textContent = provisional
      ? `Provisional estimate: ${resp.rateLow}–${resp.rateHigh}% p.a.${provisional === 'offline' && outbox.all().length ? ` ${outbox.all().length} bands-only request(s) queued.` : ''}`
      : `Server returned: ${resp.eligibility}, ${resp.rateLow}–${resp.rateHigh}% p.a.`;
    if (!provisional) { setChip(el.chip, 'REMOTE_DERIVED'); el.why.textContent = 'Sent only the bands shown on the right; the server applied its policy to them.'; }
  }
  if (em) em.out.textContent = `${inr(m)} a month at ${rate}%, ${Math.round(((m + p.monthlyDebt) / p.monthlyIncome) * 100)}% of income with existing repayments.`;
  $('result').replaceChildren(h('div', 'result',
    h('h3', '', provisional ? 'Provisional result' : 'Result'),
    h('div', 'big', `${resp.eligibility[0]!.toUpperCase()}${resp.eligibility.slice(1)} · ${inr(m)} a month`),
    h('p', '', provisional === 'offline'
      ? 'Estimated here because the server could not be reached. When you are back online, a request with bands only goes out to confirm it.'
      : provisional === 'error'
      ? 'Estimated here because the server returned an error. Nothing was queued; run the check again to retry.'
      : 'The server decided the band from coarse inputs only. The monthly figure was computed here from your exact numbers, which the server never saw.')));
}

/** Sends queued bands-only requests in order. One flush at a time; only answers for the profile on screen are applied. */
let flushing: Promise<void> | null = null;
function flush() { return (flushing ??= doFlush().finally(() => { flushing = null; })); }
async function doFlush() {
  for (let head = outbox.all()[0]; head && net.online; head = outbox.all()[0]) {
    try {
      const resp = await send<DerivedResponse>('/api/derived', head);
      outbox.shift();
      if (last?.provisional && JSON.stringify(head) === JSON.stringify(last.req)) { last = { ...last, resp, provisional: false }; renderResult(); }
    } catch (e) {
      // Still offline or the server is failing (5xx): keep the queue and retry on the next trigger.
      if (e instanceof Offline || (e instanceof HttpError && e.status >= 500)) return;
      outbox.shift(); // refused by the guard or as a bad request (4xx): retrying cannot help, and it would block every later entry
    }
  }
}

$('offline').addEventListener('change', (e) => { net.online = !(e.target as HTMLInputElement).checked; if (net.online) void flush(); });
window.addEventListener('online', () => void flush());
$('load').addEventListener('click', loadSynthetic);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (runBtn.disabled) return;
  runBtn.disabled = true; runBtn.textContent = 'Checking…'; planEl.setAttribute('aria-busy', 'true');
  run()
    .catch((err) => { console.error(err); showFormError(null, `Something went wrong: ${(err as Error).message}. Nothing beyond what is listed under "What left this browser" was sent.`); })
    .finally(() => { runBtn.disabled = false; runBtn.textContent = 'Check eligibility'; planEl.removeAttribute('aria-busy'); });
});
void flush(); // a queue left from an earlier visit goes out once the page is online
