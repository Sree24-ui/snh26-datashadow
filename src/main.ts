import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import { PROFILE_FIELDS, type DerivedResponse, type EncryptedResponse } from './contract.js';
import { classifyField, detect } from './classify.js';
import { derive, emi, features, type Profile } from './compute.js';
import { createSession, getHE } from './he.js';
import { riskLabel } from './scoring.js';
import { COMPUTATIONS, plan, type Decision } from './planner.js';
import { EgressBlocked, Offline, egressLog, net, onEgress, send, type EgressRecord } from './egress.js';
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
const form = $<HTMLFormElement>('profile');
const inputs = new Map<string, HTMLInputElement>();
const tags = new Map<string, HTMLElement>();
for (const f of PROFILE_FIELDS) {
  const input = h('input');
  input.id = `f-${f.key}`; input.name = f.key; input.autocomplete = 'off'; input.spellcheck = false;
  input.type = f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : 'text';
  if (f.kind === 'number') { input.min = '0'; input.step = '1'; input.inputMode = 'numeric'; }
  const label = h('label', 'l', f.label); label.htmlFor = input.id;
  const tag = h('span', 'cls');
  tags.set(f.key, tag); inputs.set(f.key, input);
  input.addEventListener('input', () => { refreshTag(f.key); refreshProof(); });
  form.append(h('div', 'field', h('div', '', label, tag), input));
  refreshTag(f.key);
}
function refreshTag(key: string) {
  const c = classifyField(key, inputs.get(key)!.value);
  const t = tags.get(key)!;
  t.className = `cls ${c.sensitive ? 's' : 'p'}`;
  t.textContent = c.sensitive ? 'sensitive' : 'public';
  t.title = c.reason;
}
const val = (k: string) => inputs.get(k)!.value.trim();

function loadSynthetic() {
  const p = syntheticProfile(Math.floor(Math.random() * 1e9));
  for (const [k, v] of Object.entries(p)) { inputs.get(k)!.value = v; refreshTag(k); }
  refreshProof();
}

function readProfile(): { p: Profile } | { error: string } {
  const num = (k: string) => Number(val(k));
  const bad = (k: string, msg: string) => { inputs.get(k)!.setAttribute('aria-invalid', 'true'); return { error: msg }; };
  inputs.forEach((i) => i.removeAttribute('aria-invalid'));
  const dob = new Date(val('dob'));
  if (!val('dob') || Number.isNaN(dob.getTime()) || dob > new Date()) return bad('dob', 'Enter a valid date of birth in the past.');
  if (!(num('monthlyIncome') > 0)) return bad('monthlyIncome', 'Enter your monthly income as a positive number.');
  if (!(num('monthlyDebt') >= 0) || val('monthlyDebt') === '') return bad('monthlyDebt', 'Enter your monthly repayments (0 if none).');
  if (!(num('loanAmount') > 0)) return bad('loanAmount', 'Enter the loan amount you want.');
  const t = num('tenureMonths');
  if (!Number.isInteger(t) || t < 6 || t > 360) return bad('tenureMonths', 'Tenure must be a whole number of months from 6 to 360.');
  return { p: { dob: val('dob'), monthlyIncome: num('monthlyIncome'), monthlyDebt: num('monthlyDebt'), loanAmount: num('loanAmount'), tenureMonths: t } };
}

// ---------- evidence panel ----------
const log = $<HTMLOListElement>('log');
function show(r: EgressRecord) {
  let body = r.body;
  try {
    const o = JSON.parse(r.body) as Record<string, unknown>;
    if (typeof o.ct === 'string' && o.ct.length > 200) o.ct = `${o.ct.slice(0, 64)}… (${o.ct.length.toLocaleString()} characters of ciphertext)`;
    body = JSON.stringify(o, null, 2);
  } catch { /* keep raw */ }
  const chip = r.verdict === 'sent' ? h('span', 'chip sent', `sent ${r.status}`) : h('span', 'chip blocked', 'blocked, never sent');
  const li = h('li', '', h('header', '', h('span', '', `${new Date(r.at).toLocaleTimeString()} POST ${r.endpoint} · ${Math.max(1, Math.round(r.body.length / 1024))} KB`), chip), h('pre', '', body));
  if (r.errors.length) li.append(h('p', 'why', ...r.errors.map((e) => h('div', '', e))));
  log.prepend(li);
  refreshProof();
}
onEgress(show);

function refreshProof() {
  const el = $('proof');
  const values = PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => val(f.key)).filter((v) => v.length >= 4);
  const sent = egressLog.filter((r) => r.verdict === 'sent');
  const blocked = egressLog.length - sent.length;
  if (!egressLog.length) { el.className = 'proof'; el.textContent = 'Nothing has been sent yet.'; return; }
  const leaked = values.filter((v) => sent.some((r) => r.body.includes(v)));
  el.className = `proof ${leaked.length ? 'bad' : 'ok'}`;
  el.textContent = `Checked ${values.length} sensitive profile values against ${sent.length} sent request(s): ${leaked.length} found.` + (blocked ? ` ${blocked} attempt(s) blocked before sending.` : '');
}

// ---------- the run ----------
let session: Awaited<ReturnType<typeof createSession>> | undefined;
let last: { p: Profile; resp: DerivedResponse; provisional: boolean } | null = null;
const PROVISIONAL: DerivedResponse = { eligibility: 'review', rateLow: 11, rateHigh: 14 };
const where = (d: Decision) => d.where === 'LOCAL' ? h('span', 'chip local', 'this browser') : d.where === 'DENY' ? h('span', 'chip deny', 'not allowed') : d.where === 'REMOTE_ENCRYPTED' ? h('span', 'chip encrypted', 'server, encrypted') : h('span', 'chip derived', 'server, bands only');
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

async function run() {
  const r = readProfile();
  const err = $('form-error');
  if ('error' in r) { err.textContent = r.error; err.hidden = false; return; }
  err.hidden = true;
  const { p } = r;
  const rows = new Map<string, { chip: HTMLElement; why: HTMLElement; out: HTMLElement }>();
  const planEl = $('plan'); planEl.replaceChildren();
  const he = await getHE().then(() => true, (e) => { console.error('encrypted path unavailable:', e); return false; });
  const decisions = COMPUTATIONS.map((c) => ({ c, d: plan(c, { online: net.online, he }) }));
  for (const { c, d } of decisions) {
    const chip = where(d), why = h('div', 'why', d.reason), out = h('div', 'out');
    rows.set(c.id, { chip, why, out });
    planEl.append(h('div', 'row', h('b', '', c.title), h('div', '', chip), why, out));
  }
  const el = decisions.find((x) => x.c.id === 'eligibility')!;
  let resp = PROVISIONAL, provisional = true;
  if (el.d.where === 'REMOTE_DERIVED') {
    try { resp = await send<DerivedResponse>('/api/derived', derive(p)); provisional = false; }
    catch (e) {
      if (!(e instanceof Offline)) throw e;
      const row = rows.get('eligibility')!;
      row.chip.className = 'chip local'; row.chip.textContent = 'this browser';
      row.why.textContent = 'The connection failed: showing a provisional local estimate and queueing the request.';
    }
  }
  const row = rows.get('eligibility')!;
  if (provisional) { outbox.push(derive(p)); row.out.textContent = `Provisional estimate: ${resp.rateLow}–${resp.rateHigh}% p.a. Queued ${outbox.all().length} request(s) containing bands only.`; }
  else row.out.textContent = `Server returned: ${resp.eligibility}, ${resp.rateLow}–${resp.rateHigh}% p.a.`;

  const rk = rows.get('risk-score')!;
  if (decisions.find((x) => x.c.id === 'risk-score')!.d.where === 'REMOTE_ENCRYPTED') {
    try {
      session ??= await createSession();
      const res = await send<EncryptedResponse>('/api/encrypted', session.encrypt(features(p)));
      const { contributions, score } = session.decrypt(res);
      const names = ['income', 'debt', 'loan', 'age', 'tenure'];
      rk.out.dataset.score = String(score);
      rk.out.textContent = `Risk ${score.toFixed(2)} (${riskLabel(score, res.thresholds)}), decrypted here. ` + contributions.map((c, i) => `${names[i]} ${c >= 0 ? '+' : ''}${c.toFixed(2)}`).join(' · ');
    } catch (e) {
      if (!(e instanceof Offline)) throw e;
      rk.chip.className = 'chip deny'; rk.chip.textContent = 'not allowed';
      rk.why.textContent = 'The connection failed. This needs the server, so it waits; nothing was sent in the clear.';
    }
  }

  const ids = (['pan', 'aadhaar', 'mobile', 'ifsc', 'email', 'pincode'] as const).map((k) => {
    const v = val(k).replace(/\s/g, '');
    return `${k} ${detect(val(k)).some((d) => d.id === k && d.match.replace(/\s/g, '') === v) ? 'ok' : 'invalid'}`;
  });
  rows.get('validate-ids')!.out.textContent = ids.join(' · ');

  const rate = (resp.rateLow + resp.rateHigh) / 2;
  const m = emi(p.loanAmount, rate, p.tenureMonths);
  rows.get('emi')!.out.textContent = `${inr(m)} a month at ${rate}%, ${Math.round(((m + p.monthlyDebt) / p.monthlyIncome) * 100)}% of income with existing repayments.`;

  const kyc = rows.get('kyc-lookup')!;
  const btn = h('button', 'btn', 'Try sending it anyway');
  btn.type = 'button';
  btn.addEventListener('click', async () => {
    try { await send('/api/derived', { fullName: val('fullName'), pan: val('pan') }); }
    catch (e) { if (!(e instanceof EgressBlocked)) throw e; kyc.out.textContent = 'The egress guard refused it. See the blocked entry on the right.'; }
  });
  kyc.out.append(btn);

  last = { p, resp, provisional };
  renderResult();
}

function renderResult() {
  if (!last) return;
  const { p, resp, provisional } = last;
  const rate = (resp.rateLow + resp.rateHigh) / 2;
  const m = emi(p.loanAmount, rate, p.tenureMonths);
  $('result').replaceChildren(h('div', 'result',
    h('h3', '', provisional ? 'Provisional result' : 'Result'),
    h('div', 'big', `${resp.eligibility[0]!.toUpperCase()}${resp.eligibility.slice(1)} · ${inr(m)} a month`),
    h('p', '', provisional
      ? 'Estimated here because the server could not be reached. Nothing was sent. When you are back online, a request with bands only goes out to confirm it.'
      : `The server decided the band from coarse inputs only. The monthly figure was computed here from your exact numbers, which the server never saw.`)));
}

async function flush() {
  const q = outbox.all();
  if (!q.length) return;
  let latest: DerivedResponse | null = null;
  const rest = [...q];
  while (rest.length) {
    try { latest = await send<DerivedResponse>('/api/derived', rest[0]); rest.shift(); } catch { break; }
  }
  outbox.set(rest);
  if (latest && last && !rest.length) { last = { ...last, resp: latest, provisional: false }; renderResult(); }
}

$('offline').addEventListener('change', (e) => { net.online = !(e.target as HTMLInputElement).checked; if (net.online) void flush(); });
$('load').addEventListener('click', loadSynthetic);
form.addEventListener('submit', (e) => { e.preventDefault(); void run(); });
