import './theme.css';
import './style.css';
import { PROFILE_FIELDS, type DerivedRequest, type DerivedResponse } from './contract.js';
import { classifyField, detect } from './classify.js';
import { ageYears, derive, emi, features, type Profile } from './compute.js';
import { decide, foir, foirOutcome, formatShare as pct, riskLabel, type Outcome, type Part, type RiskLabel } from './decision.js';
import { COMPUTATIONS, plan, type Decision, type Where } from './planner.js';
import { BadResponse, EgressBlocked, HttpError, Offline, Timeout, egressLog, net, onEgress, send, type EgressRecord } from './egress.js';
import { parseDerivedResponse, parseEncryptedResponse } from './validate.js';
import { outbox } from './queue.js';
import { syntheticProfile } from './synthetic.js';
import { renderJourney, type Snap, type St } from './journey.js';
import { updateSpatial } from './spatial.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Kid = Node | string;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...kids);
  return el;
}

// The encryption library is ~1.4 MB of WASM. Load it after first paint, not before the page can render.
let heMod: Promise<typeof import('./he.js')> | undefined;
const loadHE = () => (heMod ??= import('./he.js').catch((e: unknown) => { heMod = undefined; throw e; }));
const idle = (window as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
idle(() => void loadHE().then((m) => m.getHE()).catch(() => {}));

// ---------- the form ----------
const REQUIRED = new Set(['dob', 'monthlyIncome', 'monthlyDebt', 'loanAmount', 'tenureMonths']);
const GROUPS = [
  { title: 'About you', keys: ['dob', 'fullName'] },
  { title: 'Your finances', keys: ['monthlyIncome', 'monthlyDebt'] },
  { title: 'The loan', keys: ['loanAmount', 'tenureMonths'] },
];
const ID_KEYS = ['pan', 'aadhaar', 'mobile', 'email', 'ifsc', 'pincode'];
const HINT: Record<string, string> = {
  dob: 'Sent only as an age range, such as 31–39, and inside the encrypted copy.',
  fullName: 'Never leaves this browser.',
  monthlyIncome: 'Take-home pay per month, for example 85000.',
  monthlyDebt: 'Existing EMIs per month. Enter 0 if none.',
  loanAmount: 'For example 500000.',
  tenureMonths: '6 to 360. The server learns only whether it is over 20 years.',
  pan: 'Format checked here, for example ABCDE1234F.',
  aadhaar: '12 digits. The checksum is verified here.',
  mobile: '10 digits.',
  email: 'Format checked here.',
  ifsc: 'For example HDFC0001234.',
  pincode: '6 digits.',
};
// Autofill tokens help people fill the form; autofill data stays in the browser, so they do not weaken the egress claim.
const AUTOCOMPLETE: Record<string, string> = { fullName: 'name', dob: 'bday', mobile: 'tel-national', email: 'email', pincode: 'postal-code' };
const TYPE: Record<string, string> = { mobile: 'tel', email: 'email' };

const form = $<HTMLFormElement>('profile');
const inputs = new Map<string, HTMLInputElement>();
const tags = new Map<string, HTMLElement>();
const fieldErr = new Map<string, HTMLElement>();

function field(key: string) {
  const f = PROFILE_FIELDS.find((x) => x.key === key)!;
  const input = h('input');
  input.id = `f-${key}`; input.name = key; input.setAttribute('autocomplete', AUTOCOMPLETE[key] ?? 'off'); input.spellcheck = false;
  input.type = f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : TYPE[key] ?? 'text';
  if (f.kind === 'number') { input.min = '0'; input.step = '1'; input.inputMode = 'numeric'; }
  if (key === 'aadhaar' || key === 'pincode') input.inputMode = 'numeric';
  if (REQUIRED.has(key)) input.required = true;
  const label = h('label', '', f.label); label.htmlFor = input.id;
  const req = h('span', 'req', REQUIRED.has(key) ? 'Required' : 'Optional');
  const tag = h('span', 'cls'); tag.id = `t-${key}`;
  const route = REQUIRED.has(key)
    ? h('span', 'route', h('i', 'dot bl'), h('i', 'dot pu'), h('span', '', 'Range + sealed copy'))
    : h('span', 'route', h('i', 'dot g'), h('span', '', 'Stays in this browser'));
  const hint = h('span', 'hint-text', HINT[key] ?? ''); hint.id = `h-${key}`;
  const err = h('p', 'field-error'); err.id = `e-${key}`; err.hidden = true;
  input.setAttribute('aria-describedby', `${hint.id} ${tag.id}`);
  inputs.set(key, input); tags.set(key, tag); fieldErr.set(key, err);
  input.addEventListener('input', () => { refreshTag(key); refreshPreview(); drawJourney(); });
  return h('div', 'field', h('div', 'field-head', label, req), input, err, h('p', 'hint', route, tag, hint));
}
// Sub-numbers (1.1 …) are visual only: hidden from assistive tech so legends read "About you", not "1.1 About you".
const subNo = (n: string) => { const s = h('span', 'sub-no', n); s.setAttribute('aria-hidden', 'true'); return s; };
GROUPS.forEach((g, i) => form.append(h('fieldset', 'group', h('legend', '', subNo(`1.${i + 1}`), g.title), h('div', 'fields', ...g.keys.map(field)))));
const ids = h('details', 'group ids', h('summary', '', h('span', '', subNo('1.4'), 'Identity documents'), h('span', 'req', 'Optional · never sent')),
  h('p', 'group-note', 'Add these to watch the boundary work: each one is recognised as an identifier and refused if anything tries to send it.'),
  h('div', 'fields', ...ID_KEYS.map(field)));
ids.id = 'ids';
form.append(ids);

function refreshTag(key: string) {
  const c = classifyField(key, inputs.get(key)!.value);
  const t = tags.get(key)!;
  t.className = `cls ${c.sensitive ? 's' : 'p'}`;
  t.replaceChildren(c.sensitive ? 'Sensitive' : 'Public', h('span', 'sr', `: ${c.reason}.`));
  t.title = c.reason;
}
PROFILE_FIELDS.forEach((f) => refreshTag(f.key));
const val = (k: string) => inputs.get(k)!.value.trim();

function loadSynthetic() {
  const p = syntheticProfile(Math.floor(Math.random() * 1e9));
  for (const [k, v] of Object.entries(p)) { inputs.get(k)!.value = v; refreshTag(k); }
  ids.open = true;
  showFormError(null, '');
  refreshPreview();
  drawJourney();
}

const bytes = (s: string) => { const n = new TextEncoder().encode(s).length; return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`; };
const MAX_RUPEES = 1e9; // ₹100 crore a month: anything above is a typo, not a profile
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function readProfile(): { p: Profile } | { error: string; field: string } {
  const num = (k: string) => Number(val(k));
  const money = (k: string, min: number) => val(k) !== '' && Number.isFinite(num(k)) && num(k) >= min && num(k) <= MAX_RUPEES;
  const dob = val('dob');
  // Compare as local calendar dates (YYYY-MM-DD strings sort as dates), so "tomorrow" is rejected in every timezone.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(new Date(dob).getTime()) || dob > localToday()) return { field: 'dob', error: 'Enter a valid date of birth in the past.' };
  const age = ageYears(dob, new Date());
  if (age < 18 || age > 100) return { field: 'dob', error: 'This pre-check is for applicants aged 18 to 100.' };
  if (!money('monthlyIncome', 1)) return { field: 'monthlyIncome', error: 'Enter your monthly income as a positive number of rupees.' };
  if (!money('monthlyDebt', 0)) return { field: 'monthlyDebt', error: 'Enter your monthly repayments in rupees (0 if none).' };
  if (!money('loanAmount', 1)) return { field: 'loanAmount', error: 'Enter the loan amount you want in rupees.' };
  const t = num('tenureMonths');
  if (val('tenureMonths') === '' || !Number.isInteger(t) || t < 6 || t > 360) return { field: 'tenureMonths', error: 'Tenure must be a whole number of months from 6 to 360.' };
  return { p: { dob, monthlyIncome: num('monthlyIncome'), monthlyDebt: num('monthlyDebt'), loanAmount: num('loanAmount'), tenureMonths: t } };
}

function showFormError(field: string | null, msg: string) {
  const err = $('form-error');
  inputs.forEach((i, k) => { i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', `h-${k} t-${k}`); fieldErr.get(k)!.hidden = true; });
  err.hidden = !msg; err.textContent = msg;
  if (!field) return;
  const i = inputs.get(field)!, fe = fieldErr.get(field)!;
  fe.textContent = msg; fe.hidden = false;
  i.setAttribute('aria-invalid', 'true');
  i.setAttribute('aria-describedby', `e-${field} h-${field} t-${field}`);
  if (ID_KEYS.includes(field)) ids.open = true;
  i.focus();
}

/** Shows the exact bands body that a check would send now, computed by the same derive() the send uses. */
function refreshPreview() {
  const r = readProfile();
  $('preview').textContent = 'error' in r ? 'Fill in the five required figures to see it.' : JSON.stringify(derive(r.p), null, 1).replace(/\n\s*/g, '\n  ').replace('\n  }', '\n}');
  refreshDeclared();
  $('m-ranges').textContent = 'error' in r ? 'size shown once the five figures are filled in' : `${bytes(JSON.stringify(derive(r.p)))}, the exact request body`;
}

// ---------- requests that left ----------
const log = $<HTMLOListElement>('log');
const CHIP: Record<EgressRecord['verdict'], (r: EgressRecord) => HTMLElement> = {
  sent: (r) => h('span', `chip ${r.errors.length ? 'rejected' : 'sent'}`, r.errors.length ? `answer rejected (${r.status})` : `sent · ${r.status}`),
  blocked: () => h('span', 'chip blocked', '✕ blocked, never sent'),
  'no-response': () => h('span', 'chip warn', 'sent · no answer'),
};
function show(r: EgressRecord) {
  let body = r.body;
  try {
    const o = JSON.parse(r.body) as Record<string, unknown>;
    if (typeof o.ct === 'string' && o.ct.length > 200) o.ct = `${o.ct.slice(0, 48)}… (${o.ct.length.toLocaleString('en-IN')} characters of ciphertext)`;
    body = JSON.stringify(o, null, 2);
  } catch { /* keep raw */ }
  const li = h('li', '', h('header', '', h('span', '', `${new Date(r.at).toLocaleTimeString()} · POST ${r.endpoint} · ${bytes(r.body)}`), CHIP[r.verdict](r)), h('pre', '', body));
  if (r.errors.length) li.append(h('div', 'why', ...r.errors.map((e) => h('p', '', e))));
  log.prepend(li);
  $('req-count').textContent = String(egressLog.length);
  if (r.verdict === 'blocked') $<HTMLDetailsElement>('inspector').open = true; // a refusal is the moment to show the evidence
  refreshProof();
  drawJourney();
}
onEgress(show);

/**
 * Substring check of every sensitive value currently in the form against every plaintext body that left.
 * Ciphertext bodies are excluded: they are random base64, so short values would match by chance (false alarms),
 * and their content is checked structurally by the guard and the server instead.
 */
function refreshProof() {
  refreshDeclared();
  const el = $('proof');
  const out = egressLog.filter((r) => r.verdict !== 'blocked');
  const plain = out.filter((r) => r.endpoint !== '/api/encrypted');
  const blocked = egressLog.length - out.length;
  if (!egressLog.length) { el.className = 'proof'; el.textContent = 'Nothing has been sent yet.'; return; }
  const values = PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => val(f.key)).filter((v) => v.length >= 4);
  const leaked = values.filter((v) => plain.some((r) => r.body.includes(v)));
  el.className = `proof ${leaked.length ? 'bad' : 'ok'}`;
  el.textContent = `${leaked.length ? '✕' : '✓'} ${leaked.length} of ${values.length} sensitive values found in ${plain.length} readable request${plain.length === 1 ? '' : 's'}.`
    + (out.length > plain.length ? ` ${out.length - plain.length} carried only ciphertext.` : '')
    + (blocked ? ` ${blocked} blocked before sending.` : '');
}


/**
 * The declared contents (first screen) and the comparison: every DataShadow figure is read from the egress log of the
 * current run, never estimated. The conventional-form side is built here from the form only to measure it; it is never sent.
 */
function refreshDeclared() {
  const since = current?.t0 ?? Infinity;
  const mine = egressLog.filter((r) => r.at >= since);
  const ok = (ep: string) => mine.filter((r) => r.endpoint === ep && r.verdict === 'sent' && !r.errors.length).at(-1);
  const rb = ok('/api/derived'), eb = ok('/api/encrypted');
  $('d-ranges').textContent = rb ? `${bytes(rb.body)} sent` : current ? 'not sent' : 'not sent yet';
  $('d-sealed').textContent = eb ? `${bytes(eb.body)} sent` : current ? 'not sent' : 'not sent yet';
  const blocked = mine.filter((r) => r.verdict === 'blocked').length;
  $('d-ids').textContent = blocked ? `0 · ${blocked} refused` : '0 ever';
  const typical = Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, val(f.key)]));
  $('c-typical').textContent = Object.values(typical).some(Boolean) ? ` · ${bytes(JSON.stringify(typical))} for this profile` : '';
  const list = $('c-ours');
  if (!mine.length) { list.replaceChildren(h('li', 'idle', 'Nothing yet. Run the check and each request is listed here with its measured size.')); return; }
  list.replaceChildren(...mine.map((r) => {
    const sealed = r.endpoint === '/api/encrypted';
    const kind = r.verdict === 'blocked' ? 'blocked' : sealed ? 'pu' : 'bl';
    const what = r.verdict === 'blocked' ? 'Refused before sending: identity lookup' : sealed ? 'Sealed packet, ciphertext only' : 'Five ranges, readable';
    return h('li', kind, h('span', '', what), h('b', '', r.verdict === 'blocked' ? 'never sent' : bytes(r.body)));
  }));
  const values = PROFILE_FIELDS.filter((f) => f.sensitive).map((f) => val(f.key)).filter((v) => v.length >= 4);
  const plain = mine.filter((r) => r.verdict !== 'blocked' && r.endpoint !== '/api/encrypted');
  const leaked = values.filter((v) => plain.some((r) => r.body.includes(v))).length;
  $('c-proof').replaceChildren(h('b', '', String(leaked)), ` of ${values.length} sensitive values in any readable request`);
}

// ---------- the run ----------
type PolicyState = { state: 'working' } | { state: 'done'; value: DerivedResponse } | { state: 'queued' } | { state: 'failed'; why: string };
type RiskState = { state: 'working' } | { state: 'done'; score: number; label: RiskLabel; contributions: number[] } | { state: 'waiting' } | { state: 'failed'; why: string };
// riskStep is display state only: which real step of the encrypted check is in progress.
interface Run { p: Profile; req: DerivedRequest; policy: PolicyState; risk: RiskState; plan: Map<string, Decision>; t0: number; riskStep: 'keys' | 'transit' }

let current: Run | null = null; // the only run whose answers may reach the page
let session: ReturnType<typeof import('./he.js')['createSession']> | undefined;
const DERIVED_TIMEOUT = 8_000, ENCRYPTED_TIMEOUT = 20_000; // encrypted: ~314 KB up and ~175 KB down on a slow mobile link

/** Plain-language reason for a failed step. Internal error text goes to the console, not the page. */
function failure(e: unknown, what: string): string {
  if (e instanceof Timeout) return `The server did not answer within ${e.ms / 1000} seconds.`;
  if (e instanceof HttpError) return `The server returned an error (${e.status}).`;
  if (e instanceof BadResponse) return 'The server’s answer did not match the agreed format, so it was not used.';
  if (e instanceof EgressBlocked) return 'The egress guard refused the request.';
  console.error(e);
  return `The ${what} could not be completed in this browser.`;
}

async function runPolicy(run: Run) {
  try { run.policy = { state: 'done', value: await send('/api/derived', run.req, parseDerivedResponse, DERIVED_TIMEOUT) }; }
  catch (e) {
    if (e instanceof Offline) { outbox.set(run.req); run.policy = { state: 'queued' }; }
    else run.policy = { state: 'failed', why: failure(e, 'policy check') };
  }
  if (current === run) render(); // show each answer as it lands, not when the slower check finishes
}
async function runRisk(run: Run) {
  try {
    run.riskStep = 'keys'; if (current === run) render();
    const he = await loadHE();
    session ??= he.createSession().catch((e: unknown) => { session = undefined; throw e; }); // one key pair per page
    const s = await session;
    run.riskStep = 'transit'; if (current === run) render(); // keys exist; the sealed copy is encrypted and sent next
    const res = await send('/api/encrypted', s.encrypt(features(run.p)), parseEncryptedResponse, ENCRYPTED_TIMEOUT);
    const { contributions, score } = s.decrypt(res);
    run.risk = { state: 'done', score, contributions, label: riskLabel(score, res.thresholds) };
  } catch (e) {
    run.risk = e instanceof Offline ? { state: 'waiting' } : { state: 'failed', why: failure(e, 'encrypted risk check') };
  }
  if (current === run) render();
}

async function run() {
  const r = readProfile();
  if ('error' in r) { showFormError(r.field, r.error); current = null; render(); return; } // never leave a previous profile's result on screen
  showFormError(null, '');
  const p = r.p;
  const thisRun: Run = { p, req: derive(p), policy: { state: 'working' }, risk: { state: 'working' }, plan: new Map(), t0: Date.now(), riskStep: 'keys' };
  current = thisRun;
  render();
  const top = $('journey').getBoundingClientRect().top;
  if (top > innerHeight * 0.6 || top < 0) $('journey').scrollIntoView({ block: 'start' }); // show the journey map while the check runs; the result follows it
  const he = await loadHE().then((m) => m.getHE()).then(() => true, (e: unknown) => { console.error('encrypted path unavailable:', e); return false; });
  for (const c of COMPUTATIONS) thisRun.plan.set(c.id, plan(c, { online: net.online, he }));
  const where = (id: string) => thisRun.plan.get(id)!.where;
  const work: Promise<void>[] = [];
  if (where('eligibility') === 'REMOTE_DERIVED') work.push(runPolicy(thisRun));
  else { outbox.set(thisRun.req); thisRun.policy = { state: 'queued' }; }
  if (where('risk-score') === 'REMOTE_ENCRYPTED') work.push(runRisk(thisRun));
  else thisRun.risk = he ? { state: 'waiting' } : { state: 'failed', why: 'The encryption library could not start in this browser.' };
  render();
  await Promise.all(work);
  render();
}

/** On reconnect: send the queued bands (one slot, the profile on screen) and run a risk check that was waiting. */
let reconnecting: Promise<void> | null = null;
function reconnect() { return (reconnecting ??= doReconnect().finally(() => { reconnecting = null; })); }
async function doReconnect() {
  if (!net.online) return;
  const q = outbox.get();
  const run = current;
  if (q) {
    try {
      const value = await send('/api/derived', q, parseDerivedResponse, DERIVED_TIMEOUT);
      outbox.clear();
      if (run && current === run && run.policy.state === 'queued' && JSON.stringify(q) === JSON.stringify(run.req)) run.policy = { state: 'done', value };
    } catch (e) {
      if (e instanceof Offline) return; // still offline: keep it for the next trigger
      outbox.clear(); // a refusal, error or timeout will not fix itself by resending; the user can run the check again
      if (run && current === run && run.policy.state === 'queued') run.policy = { state: 'failed', why: failure(e, 'policy check') };
    }
  }
  if (run && current === run && run.risk.state === 'waiting') {
    run.risk = { state: 'working' }; render();
    await runRisk(run);
  }
  if (run && current === run) render();
}

// ---------- rendering ----------
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const CHIPS: Record<Where | 'FAILED' | 'WORKING', [string, string]> = {
  LOCAL: ['local', 'this browser'], DENY: ['deny', 'not sent'], REMOTE_ENCRYPTED: ['encrypted', 'server · encrypted'],
  REMOTE_DERIVED: ['derived', 'server · ranges only'], REMOTE_PUBLIC: ['derived', 'server · public data'], QUEUED: ['queued', 'queued'],
  FAILED: ['failed', 'failed'], WORKING: ['working', 'working…'],
};
const chip = (w: keyof typeof CHIPS) => h('span', `chip ${CHIPS[w][0]}`, CHIPS[w][1]);
const OUTCOME: Record<Outcome, { title: string; next: string }> = {
  likely: { title: 'Likely eligible', next: 'Under this prototype’s illustrative policy you would likely qualify. A real lender applies its own criteria and verifies your documents.' },
  review: { title: 'Needs a closer look', next: 'An application would probably go to manual review. A smaller loan or lower existing repayments helps most.' },
  unlikely: { title: 'Unlikely to be approved now', next: 'Consider a smaller loan, a longer tenure, or paying down existing repayments before applying.' },
};
const WORD: Record<Outcome, string> = { likely: 'Likely', review: 'Review', unlikely: 'Unlikely' };
const PART_NAME: Record<Part, string> = { policy: 'Bank policy on your ranges', risk: 'Risk score on your exact figures', affordability: 'Affordability' };

function render() {
  renderPlan();
  renderResult();
  refreshProof();
  drawJourney();
}

/** Snapshot of the real run for the journey map: states from the run, sizes only from requests that actually left. */
function drawJourney() {
  const run = current;
  const since = run?.t0 ?? 0;
  const sent = (ep: string) => egressLog.filter((r) => r.at >= since && r.endpoint === ep && r.verdict === 'sent' && !r.errors.length && r.status === 200).at(-1);
  const kyc: St = egressLog.some((r) => r.verdict === 'blocked' && r.at >= since) ? 'blocked' : run ? 'wait' : 'idle';
  const ids = ID_KEYS.filter((k) => val(k)).length + (val('fullName') ? 1 : 0);
  const idText = `${ids ? `${ids} identifier${ids === 1 ? '' : 's'} entered; none` : 'Identity details'} can leave: the guard refuses them.`;
  if (!run) {
    const i: St = 'idle';
    const idle: Snap = { run: false, blueOut: i, policy: i, blueBack: i, afford: i, seal: i, purpleOut: i, compute: i, purpleBack: i, unseal: i, result: i, kyc, board: [
      { stage: 'Identity', where: 'this browser', state: 'done', text: idText, line: 'g' },
      { stage: 'Five ranges', where: 'to bank policy', state: 'idle', line: 'bl', text: 'Not sent yet. The exact body is shown in “Before you send”.' },
      { stage: 'Sealed packet', where: 'to blind compute', state: 'idle', line: 'pu', text: 'Not sent yet. Your exact figures, encrypted with a key made in this page.' },
      { stage: 'Assessment', where: 'this browser', state: 'idle', line: 'hub', text: 'Run the check to start the journey.' },
    ] };
    renderJourney($('map'), $('board'), idle);
    updateSpatial(idle);
    return;
  }
  const { aff, d, status } = statusOf(run);
  const pol = run.policy.state, rk = run.risk.state, transit = rk === 'working' && run.riskStep === 'transit';
  const pick = <T extends string>(k: T, m: Partial<Record<T, St>>, dflt: St): St => m[k] ?? dflt;
  const rb = sent('/api/derived'), eb = sent('/api/encrypted');
  const snap: Snap = {
    run: true,
    blueOut: pick(pol, { working: 'active', done: 'done', queued: 'queued', failed: 'failed' }, 'wait'),
    policy: pick(pol, { working: 'active', done: 'done', failed: 'failed' }, 'wait'),
    blueBack: pol === 'done' ? 'done' : 'wait',
    afford: aff ? 'done' : pol === 'failed' ? 'failed' : 'wait',
    seal: rk === 'working' ? (transit ? 'done' : 'active') : rk === 'done' ? 'done' : 'wait',
    purpleOut: rk === 'working' ? (transit ? 'active' : 'wait') : pick(rk, { done: 'done', waiting: 'queued', failed: 'failed' }, 'wait'),
    compute: transit ? 'active' : pick(rk, { done: 'done', failed: 'failed' }, 'wait'),
    purpleBack: rk === 'done' ? 'done' : 'wait',
    unseal: rk === 'done' ? 'done' : 'wait',
    result: status === 'final' ? 'done' : status === 'unavailable' ? 'failed' : status === 'checking' ? 'active' : 'wait',
    kyc,
    ...(rb ? { rangesBytes: bytes(rb.body) } : {}),
    ...(eb ? { sealedBytes: bytes(eb.body) } : {}),
    board: [],
  };
  const polText: Record<PolicyState['state'], string> = {
    working: 'Crossing the boundary. Waiting for the bank’s answer.',
    done: `Arrived${rb ? ` · ${bytes(rb.body)} measured` : ''}. The bank applied its policy to the five ranges only.`,
    queued: 'Gate closed: offline. Queued, and sent when you reconnect.',
    failed: run.policy.state === 'failed' ? run.policy.why : '',
  };
  const rkText: Record<RiskState['state'], string> = {
    working: transit ? 'Sealed and sent. The server computes on ciphertext without a key.' : 'Making a key pair in this page and sealing your figures.',
    done: `Returned and unsealed here${eb ? ` · ${bytes(eb.body)} sent` : ''}. The server never saw your figures or the score.`,
    waiting: 'Gate closed: offline. Never sent in the clear; runs when you reconnect.',
    failed: run.risk.state === 'failed' ? `${run.risk.why} Nothing was sent in the clear.` : '',
  };
  snap.board = [
    { stage: 'Identity', where: 'this browser', state: 'done', text: idText, line: 'g' },
    { stage: 'Five ranges', where: 'to bank policy', line: 'bl', state: snap.blueOut, text: polText[pol] },
    { stage: 'Sealed packet', where: 'to blind compute', line: 'pu', state: snap.compute === 'done' ? 'done' : snap.purpleOut === 'wait' ? snap.seal : snap.purpleOut, text: rkText[rk] },
    { stage: 'Affordability', where: 'this browser', line: 'g', state: snap.afford, text: aff ? `${pct(aff.foir)} of income with the new EMI. Computed here.` : 'Waits for the rate from the bank policy.' },
    ...(kyc === 'blocked' ? [{ stage: 'KYC lookup', where: 'refused at boundary', line: 'k' as const, state: 'blocked' as St, text: 'Name and PAN were refused by the egress guard. Never sent.' }] : []),
    { stage: 'Assessment', where: 'this browser', line: 'hub', state: snap.result, text: d.status === 'final' ? `${OUTCOME[d.outcome].title}. See your result below.` : status === 'unavailable' ? 'No result: one check could not be completed.' : status === 'pending' ? 'No result yet. Nothing is estimated.' : 'Working…' },
  ];
  renderJourney($('map'), $('board'), snap);
  updateSpatial(snap);
}

function affordability(run: Run) {
  if (run.policy.state !== 'done') return null;
  const rate = (run.policy.value.rateLow + run.policy.value.rateHigh) / 2;
  const m = emi(run.p.loanAmount, rate, run.p.tenureMonths);
  return { rate, emi: m, foir: foir(m, run.p.monthlyDebt, run.p.monthlyIncome) };
}

function statusOf(run: Run) {
  const aff = affordability(run);
  const risk = run.risk.state === 'done' ? run.risk.label : null;
  const d = decide({ policy: run.policy.state === 'done' ? run.policy.value.eligibility : null, risk, foir: aff?.foir ?? null });
  const working = run.policy.state === 'working' || run.risk.state === 'working';
  const failed = run.policy.state === 'failed' || run.risk.state === 'failed';
  const status = d.status === 'final' ? 'final' : working ? 'checking' : failed ? 'unavailable' : 'pending';
  return { aff, d, status } as const;
}

function renderResult() {
  const box = $('result');
  const run = current;
  if (!run) { box.replaceChildren(h('p', 'empty', 'Run the check to see your result here.')); return; }
  const { aff, d, status } = statusOf(run);

  // ---- the three parts, each with its own state ----
  const partRow = (part: Part, value: string, detail: string, state: string, decided = false) =>
    h('li', `part part-${part} ${state}`, h('div', 'part-head', h('span', 'part-name', PART_NAME[part]), h('span', `part-state ${state}`, value)), h('p', 'part-detail', detail),
      ...(decided ? [h('p', 'decided', '◆ This decided the result')] : []));
  const decided = (k: Part) => d.status === 'final' && d.decidedBy.includes(k) && d.outcome !== 'likely';
  const pol = run.policy;
  const polRow = pol.state === 'done'
    ? partRow('policy', WORD[pol.value.eligibility], `${pol.value.rateLow}–${pol.value.rateHigh}% a year. Decided by the server from your five ranges only.`, 'done', decided('policy'))
    : pol.state === 'queued' ? partRow('policy', 'Queued', 'Your ranges will be sent when you reconnect. Nothing is estimated meanwhile.', 'pending')
    : pol.state === 'failed' ? partRow('policy', 'Failed', pol.why, 'failed')
    : partRow('policy', 'Checking…', 'Sending your five ranges.', 'working');
  const rk = run.risk;
  const riskRow = rk.state === 'done'
    ? partRow('risk', `${rk.label[0]!.toUpperCase()}${rk.label.slice(1)}`, `Score ${rk.score.toFixed(2)}. The server computed it on encrypted figures; it was unlocked in this browser.`, 'done', decided('risk'))
    : rk.state === 'waiting' ? partRow('risk', 'Waiting', 'Needs the server and is never sent in the clear. It runs when you reconnect.', 'pending')
    : rk.state === 'failed' ? partRow('risk', 'Failed', `${rk.why} Nothing was sent in the clear.`, 'failed')
    : partRow('risk', 'Checking…', 'Encrypting your figures here and sending the locked copy.', 'working');
  if (rk.state === 'done') riskRow.dataset.score = String(rk.score);
  const AFF_WORD: Record<Outcome, string> = { likely: 'Within limit', review: 'Borderline', unlikely: 'Over limit' };
  const affRow = aff
    ? partRow('affordability', AFF_WORD[foirOutcome(aff.foir)], `${inr(aff.emi)} a month at ${aff.rate}%. With existing repayments that is ${pct(aff.foir)} of income. Illustrative prototype limits: within up to 40%, borderline up to 55%. Computed here.`, 'done', decided('affordability'))
    : partRow('affordability', pol.state === 'failed' ? 'Not available' : 'Waiting', 'Needs the interest rate from the bank policy.', pol.state === 'failed' ? 'failed' : 'pending');

  // ---- headline ----
  const HEAD: Record<typeof status, string> = { final: 'Illustrative assessment', checking: 'Checking…', pending: 'Waiting for the server', unavailable: 'Result unavailable' };
  const card = h('div', `result ${status}`);
  card.dataset.status = status;
  card.append(h('h3', 'status-label', HEAD[status]));
  if (d.status === 'final') {
    card.append(h('p', 'verdict', OUTCOME[d.outcome].title),
      h('p', 'next', OUTCOME[d.outcome].next));
    // The figures behind the parts, set as numbers. Only values this run computed; no data-score here (the risk part carries it).
    const cell = (k: string, v: string) => h('div', 'metric', h('dt', 'metric-k', k), h('dd', 'metric-v', v));
    const cells: HTMLElement[] = [];
    if (pol.state === 'done') cells.push(cell('Rate range', `${pol.value.rateLow}–${pol.value.rateHigh}% p.a.`));
    if (rk.state === 'done') cells.push(cell('Risk score', rk.score.toFixed(2)));
    if (aff) cells.push(cell('Repayment share', pct(aff.foir)));
    if (cells.length) card.append(h('dl', 'metrics', ...cells));
  } else if (status === 'pending') {
    card.append(h('p', 'verdict quiet', 'No result yet'),
      h('p', 'next', 'Nothing personal has been estimated. An accurate result needs the bank’s policy and the encrypted risk check, which run on the server. Your ranges are queued; nothing is sent in the clear.'));
  } else if (status === 'unavailable') {
    const retry = h('button', 'pill small', 'Run the check again');
    retry.type = 'button';
    retry.addEventListener('click', () => form.requestSubmit());
    card.append(h('p', 'verdict quiet', 'No result'),
      h('p', 'next', 'One of the checks could not be completed, so there is no overall result. Nothing was queued.'), retry);
  } else {
    card.append(h('p', 'verdict quiet', 'Working…'));
  }
  card.append(h('ul', 'parts', polRow, riskRow, affRow));
  if (d.status === 'final') card.append(h('p', 'rule', 'A deterministic, rule-based assessment by a prototype: the most cautious of the three checks decides. It is not a validated lending model, a lender’s decision or a loan approval. The 40% and 55% affordability limits are illustrative prototype values.'));
  box.replaceChildren(card);
}

function renderPlan() {
  const el = $('plan');
  const run = current;
  if (!run || !run.plan.size) { el.replaceChildren(h('p', 'empty', run ? 'Placing each computation…' : 'Each computation is placed in this browser or on the server, with the reason.')); return; }
  const rows: HTMLElement[] = [];
  const aff = affordability(run);
  for (const c of COMPUTATIONS) {
    const d = run.plan.get(c.id)!;
    let w: keyof typeof CHIPS = d.where;
    let out: Kid = '';
    let why = d.reason;
    if (c.id === 'eligibility') {
      const s = run.policy;
      if (s.state === 'done') { w = 'REMOTE_DERIVED'; out = `${s.value.eligibility} · ${s.value.rateLow}–${s.value.rateHigh}% p.a.`; why = 'Sent only the five ranges; the server applied its policy to them.'; }
      else if (s.state === 'queued') { w = 'QUEUED'; out = 'queued: sends on reconnect'; }
      else if (s.state === 'failed') { w = 'FAILED'; out = s.why; }
      else w = 'WORKING';
    } else if (c.id === 'risk-score') {
      const s = run.risk;
      if (s.state === 'done') { const names = ['income', 'debt', 'loan', 'age', 'tenure']; out = s.contributions.map((v, i) => `${names[i]} ${v >= 0 ? '+' : ''}${v.toFixed(2)}`).join(' · '); }
      else if (s.state === 'failed') { w = 'FAILED'; out = s.why; }
      else if (s.state === 'working') w = 'WORKING';
    } else if (c.id === 'emi') {
      out = aff ? `${inr(aff.emi)} a month at ${aff.rate}%, ${pct(aff.foir)} of income with existing repayments` : 'waits for the rate from the bank policy';
    } else if (c.id === 'validate-ids') {
      out = ID_KEYS.map((k) => {
        const v = val(k);
        if (!v) return `${k}: not given`;
        return `${k}: ${detect(v).some((x) => x.id === k && x.match.replace(/\s/g, '') === v.replace(/\s/g, '')) ? 'valid format' : 'not a valid format'}`;
      }).join(' · ');
    } else if (c.id === 'kyc-lookup') {
      const btn = h('button', 'ghost small', 'Try sending it anyway');
      const status = h('p', 'status'); status.setAttribute('role', 'status');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        try { await send('/api/derived', { fullName: val('fullName'), pan: val('pan') }, parseDerivedResponse); status.textContent = 'Unexpected: the request was sent.'; }
        catch (e) {
          if (e instanceof EgressBlocked) btn.closest('.row')?.classList.add('refused');
          status.textContent = e instanceof EgressBlocked ? 'Refused by the egress guard before sending. The blocked attempt is listed under “Inspect every request”.' : failure(e, 'request');
        }
      });
      out = h('span', 'kyc', btn, status);
    }
    const li = h('li', 'row', h('div', 'row-head', h('b', '', c.title), chip(w)), h('p', 'why', why), out ? h('div', 'out', out) : '');
    if (c.id === 'kyc-lookup' && egressLog.some((r) => r.verdict === 'blocked' && r.at >= (current?.t0 ?? Infinity))) li.classList.add('refused');
    rows.push(li);
  }
  el.replaceChildren(h('ol', 'rows', ...rows));
}

// ---------- wiring ----------
const runBtn = $<HTMLButtonElement>('run');
const runBtns = [...document.querySelectorAll<HTMLButtonElement>('button[form="profile"]')]; // the panel button, plus the top one on narrow screens
const busy = (on: boolean) => runBtns.forEach((b) => { b.disabled = on; b.textContent = on ? 'Checking…' : 'Run the private check'; });
// The exact request stays one tap away on narrow screens instead of pushing the button further down.
if (matchMedia('(max-width: 800px)').matches) $<HTMLDetailsElement>('preview-box').open = false;
$('offline').addEventListener('change', (e) => { net.online = !(e.target as HTMLInputElement).checked; if (net.online) void reconnect(); });
window.addEventListener('online', () => void reconnect());
$('load').addEventListener('click', loadSynthetic);
// "See it run": the genuine workflow on a synthetic profile. Same form, same guard, same requests as a manual run.
$('demo').addEventListener('click', () => { if (runBtn.disabled) return; loadSynthetic(); form.requestSubmit(); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (runBtn.disabled) return; // one run at a time; every step below has a deadline, so this always comes back
  busy(true); $('plan').setAttribute('aria-busy', 'true');
  run()
    .catch((err) => { console.error(err); current = null; render(); showFormError(null, 'Something went wrong in this browser, so there is no result. Nothing beyond what is listed under “Inspect every request” was sent.'); })
    .finally(() => {
      busy(false); $('plan').removeAttribute('aria-busy');
      // Disabling the focused button drops focus to <body>; put keyboard users on the result instead of the top of the page.
      if (document.activeElement === document.body) $('result-h').focus({ preventScroll: true });
    });
});
// A queue left by an earlier visit has no profile on screen to confirm, so sending it would disclose bands for nothing.
outbox.clear();
refreshPreview();
drawJourney();
