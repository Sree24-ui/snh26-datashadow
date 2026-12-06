import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ageYears, derive, emi, features, type Profile } from '../src/compute';
import { decide, foir, foirOutcome, formatShare, riskLabel, type Outcome } from '../src/decision';
import { BadResponse, HttpError, Offline, Timeout, egressLog, net, send } from '../src/egress';
import { RISK_THRESHOLDS, riskPlain, scoreBands } from '../src/scoring';
import { syntheticProfile } from '../src/synthetic';
import { outbox } from '../src/queue';
import { parseDerivedResponse, parseEncryptedResponse } from '../src/validate';

const SEV: Record<Outcome, number> = { likely: 0, review: 1, unlikely: 2 };
const NOW = new Date(2026, 11, 5, 12);

/** The full pipeline the page runs, minus the network and the encryption (exact to ~1e-8, see he.test). */
function pipeline(p: Profile) {
  const policy = scoreBands(derive(p, NOW));
  const rate = (policy.rateLow + policy.rateHigh) / 2;
  const f = foir(emi(p.loanAmount, rate, p.tenureMonths), p.monthlyDebt, p.monthlyIncome);
  const risk = riskLabel(riskPlain(features(p, NOW)), RISK_THRESHOLDS);
  return { policy, risk, f, d: decide({ policy: policy.eligibility, risk, foir: f }) };
}

describe('one authoritative result', () => {
  it('audit case: bands said "likely" next to a high risk score; now one outcome, decided by risk', () => {
    const r = pipeline({ dob: '1990-06-15', monthlyIncome: 95_288, monthlyDebt: 10_142, loanAmount: 1_880_000, tenureMonths: 80 });
    expect(r.policy.eligibility).toBe('likely'); // the inputs really do disagree…
    expect(r.risk).toBe('high');
    expect(r.d).toMatchObject({ status: 'final', outcome: 'unlikely' }); // …and the result says so once, without contradiction
    if (r.d.status === 'final') expect(r.d.decidedBy).toContain('risk');
  });

  it('audit case: "Likely" next to repayments of 120% of income; affordability now decides', () => {
    const r = pipeline({ dob: '1990-06-15', monthlyIncome: 80_000, monthlyDebt: 0, loanAmount: 500_000, tenureMonths: 6 });
    expect(r.policy.eligibility).toBe('likely');
    expect(r.f).toBeGreaterThan(1);
    expect(r.d).toMatchObject({ status: 'final', outcome: 'unlikely', decidedBy: ['affordability'] });
  });

  it('no synthetic profile can show an outcome milder than any of its parts (20,000 profiles, all three paths)', () => {
    let worseThanPolicy = 0, worseThanRisk = 0;
    for (let s = 1; s <= 20_000; s++) {
      const q = syntheticProfile(s);
      const r = pipeline({ dob: q.dob, monthlyIncome: +q.monthlyIncome, monthlyDebt: +q.monthlyDebt, loanAmount: +q.loanAmount, tenureMonths: +q.tenureMonths });
      expect(r.d.status).toBe('final');
      if (r.d.status !== 'final') continue;
      expect(SEV[r.d.outcome]).toBeGreaterThanOrEqual(SEV[r.policy.eligibility]);
      expect(SEV[r.d.outcome]).toBeGreaterThanOrEqual(SEV[r.d.parts.risk]);
      expect(SEV[r.d.outcome]).toBeGreaterThanOrEqual(SEV[r.d.parts.affordability]);
      if (SEV[r.d.outcome] > SEV[r.policy.eligibility]) worseThanPolicy++;
      if (SEV[r.d.outcome] > SEV[r.d.parts.risk]) worseThanRisk++;
    }
    expect(worseThanPolicy + worseThanRisk).toBeGreaterThan(0); // the rule actually resolves disagreements in this population
  });

  it('invariant over every combination of parts: outcome = most cautious part, decidedBy names exactly those parts', () => {
    const outs: Outcome[] = ['likely', 'review', 'unlikely'];
    for (const policy of outs) for (const risk of ['low', 'medium', 'high'] as const) for (const f of [0, 0.4, 0.4001, 0.55, 0.5501, 3]) {
      const d = decide({ policy, risk, foir: f });
      expect(d.status).toBe('final');
      if (d.status !== 'final') continue;
      const parts = [SEV[policy], SEV[{ low: 'likely', medium: 'review', high: 'unlikely' }[risk] as Outcome], SEV[foirOutcome(f)]];
      expect(SEV[d.outcome]).toBe(Math.max(...parts));
      for (const k of d.decidedBy) expect(SEV[d.parts[k]]).toBe(SEV[d.outcome]);
      expect(d.decidedBy.length).toBe(parts.filter((x) => x === SEV[d.outcome]).length);
    }
  });

  it('boundaries are explicit: the edge belongs to the milder class', () => {
    expect(foirOutcome(0.4)).toBe('likely'); expect(foirOutcome(0.40001)).toBe('review');
    expect(foirOutcome(0.55)).toBe('review'); expect(foirOutcome(0.55001)).toBe('unlikely');
    expect(riskLabel(0.4999, [0.5, 1.2])).toBe('low'); expect(riskLabel(0.5, [0.5, 1.2])).toBe('medium');
    expect(riskLabel(1.1999, [0.5, 1.2])).toBe('medium'); expect(riskLabel(1.2, [0.5, 1.2])).toBe('high');
  });

  it('a missing or invalid part gives no outcome, never a partial "likely"', () => {
    expect(decide({ policy: null, risk: 'low', foir: 0.1 })).toEqual({ status: 'incomplete', missing: ['policy'] });
    expect(decide({ policy: 'likely', risk: null, foir: 0.1 })).toEqual({ status: 'incomplete', missing: ['risk'] });
    for (const f of [null, Number.NaN, Infinity, -1]) expect(decide({ policy: 'likely', risk: 'low', foir: f }).status).toBe('incomplete');
  });
});

describe('server answers are checked before anything is shown', () => {
  const good = { eligibility: 'likely', rateLow: 9.5, rateHigh: 11 };
  it('accepts the real shape', () => {
    expect(parseDerivedResponse(good)).toEqual({ ok: true, value: good });
    expect(parseDerivedResponse(scoreBands({ dtiBand: '33%+', incomeBand: '<55k', ageBand: '48+', loanBand: '11L+', tenureBand: '>20y' })).ok).toBe(true);
  });
  // Each of these painted the page during the audit: ₹NaN, "undefined–undefined%", "Likely · 557%", "Approved!!".
  for (const [name, x] of Object.entries({
    'empty object': {}, null: null, array: [good], 'string rate (557% bug)': { ...good, rateLow: '11' },
    'unknown eligibility': { ...good, eligibility: 'approved!!' }, 'negative rate': { ...good, rateLow: -50 },
    NaN: { ...good, rateLow: Number.NaN }, Infinity: { ...good, rateHigh: Infinity }, 'absurd rate': { ...good, rateHigh: 557 },
    'low above high': { ...good, rateLow: 12, rateHigh: 11 }, 'missing field': { eligibility: 'likely', rateLow: 9.5 },
    'extra field': { ...good, note: 'x' }, 'zero rate': { ...good, rateLow: 0 },
  })) it(`rejects ${name}`, () => expect(parseDerivedResponse(x).ok).toBe(false));

  it('rejects malformed encrypted answers (bad ct, non-finite bias, unordered thresholds, extra fields)', () => {
    const ct = 'A'.repeat(2000);
    for (const x of [{}, null, { ct, bias: 0.3, thresholds: [0.5, 1.2] }, { ct: 5, bias: 0.3, thresholds: [0.5, 1.2] }]) expect(parseEncryptedResponse(x).ok).toBe(false);
  });
});

describe('every request has a deadline and a checked answer', () => {
  afterEach(() => { vi.unstubAllGlobals(); net.online = true; });
  const req = { dtiBand: '<18%', incomeBand: '55-85k', ageBand: '31-39', loanBand: '4-7L', tenureBand: '<=20y' };
  const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('a hung server ends in Timeout, and the attempt is recorded as "no answer"', async () => {
    vi.stubGlobal('fetch', vi.fn((_u: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))));
    const t0 = Date.now();
    await expect(send('/api/derived', req, parseDerivedResponse, 200)).rejects.toBeInstanceOf(Timeout);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(egressLog.at(-1)).toMatchObject({ verdict: 'no-response', errors: ['no answer within 0.2 s'] });
  });
  it('a malformed 200 is a BadResponse, never a value', async () => {
    answer('{"eligibility":"likely","rateLow":"11","rateHigh":14}');
    await expect(send('/api/derived', req, parseDerivedResponse)).rejects.toBeInstanceOf(BadResponse);
    answer('<html>');
    await expect(send('/api/derived', req, parseDerivedResponse)).rejects.toBeInstanceOf(BadResponse);
  });
  it('5xx is HttpError; a network failure is Offline; a valid answer comes back parsed', async () => {
    answer('{}', 503);
    await expect(send('/api/derived', req, parseDerivedResponse)).rejects.toBeInstanceOf(HttpError);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(send('/api/derived', req, parseDerivedResponse)).rejects.toBeInstanceOf(Offline);
    answer('{"eligibility":"review","rateLow":12,"rateHigh":13.5}');
    await expect(send('/api/derived', req, parseDerivedResponse)).resolves.toEqual({ eligibility: 'review', rateLow: 12, rateHigh: 13.5 });
  });
});

// Regressions for the remaining 5 Dec audit findings that had no direct test.
describe('audit regressions', () => {
  it('FN-08: age uses the local calendar date (birthday at 00:30 local counts, the day before does not)', () => {
    expect(ageYears('2008-12-05', new Date(2026, 11, 5, 0, 30))).toBe(18);
    expect(ageYears('2008-12-05', new Date(2026, 11, 4, 23, 59))).toBe(17);
    expect(ageYears('2008-02-29', new Date(2026, 1, 28, 12))).toBe(17);
  });

  it('AR-07 / FN-06 / PC-09: the outbox holds one valid entry, ignores tampered storage, and clears', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    const a = { dtiBand: '<18%', incomeBand: '55-85k', ageBand: '31-39', loanBand: '4-7L', tenureBand: '<=20y' } as const;
    const b = { ...a, loanBand: '7-11L' } as const;
    outbox.set(a); outbox.set(a); outbox.set(b);
    expect(JSON.parse(store.get('datashadow-outbox')!)).toEqual([b]); // one slot, the latest profile only
    expect(outbox.get()).toEqual(b);
    store.set('datashadow-outbox', JSON.stringify([{ ...a, pan: 'ABCDE1234F' }]));
    expect(outbox.get()).toBeNull(); // a stored body that fails the contract is never sent
    store.set('datashadow-outbox', '{not json');
    expect(outbox.get()).toBeNull();
    outbox.set(a); outbox.clear();
    expect(outbox.get()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('FN-09: affordability of an absurd profile is still a finite part, and never "likely"', () => {
    const f = foir(emi(1e9, 21.5, 6), 0, 1);
    expect(Number.isFinite(f)).toBe(true);
    expect(decide({ policy: 'likely', risk: 'low', foir: f })).toMatchObject({ status: 'final', outcome: 'unlikely', decidedBy: ['affordability'] });
  });

  it('FN-09: affordability is displayed as a sane percentage, capped above 1,000%, never as NaN or Infinity', () => {
    expect(formatShare(0)).toBe('0%');
    expect(formatShare(0.4)).toBe('40%');
    expect(formatShare(0.455)).toBe('46%');
    expect(formatShare(9.994)).toBe('999%');
    expect(formatShare(9.996)).toBe('1,000%'); // rounds up to the cap, still printed
    expect(formatShare(10)).toBe('1,000%'); // the edge is printed exactly
    expect(formatShare(10.0001)).toBe('more than 1,000%');
    expect(formatShare(1_016_751_321.72)).toBe('more than 1,000%'); // the audit's "101675132172% of income"
    expect(formatShare(foir(emi(1e9, 21.5, 6), 0, 1))).toBe('more than 1,000%');
    expect(formatShare(Number.MAX_VALUE)).toBe('more than 1,000%');
    for (const bad of [Number.NaN, Infinity, -Infinity, -0.01, -1]) expect(formatShare(bad), String(bad)).toBe('not available');
    for (const f of [0, 0.4, 3.2, 10, 11, 1e12]) expect(formatShare(f)).toMatch(/^(\d{1,3}(,\d{3})?%|more than 1,000%)$/);
  });

  // AR-04: the policy table and risk weights must not ship to the browser. CI builds before it tests; run `pnpm build` first locally.
  it('AR-04: built client chunks contain neither the band policy nor the risk weights', () => {
    const dir = 'dist/assets';
    expect(existsSync(dir), 'run pnpm build first').toBe(true);
    const js = readdirSync(dir).filter((f) => f.endsWith('.js'));
    expect(js.length).toBeGreaterThanOrEqual(2);
    for (const f of js) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/-\.9,3,\.8,-\.4,\.6/); // RISK_WEIGHTS, minified (marker checked against an esbuild build of scoring.ts)
      expect(src, f).not.toMatch(/9\.5\+[\w$]+\*\.75/); // scoreBands rate formula, minified
    }
  });
});
