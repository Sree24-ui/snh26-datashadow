// Property and fuzz tests. Seeded and reproducible: FUZZ_SEED=<n> FUZZ_RUNS=<n> pnpm test.
// Defaults keep `pnpm test` fast; CI's scheduled job runs them deep. A failure message always names the seed.
import { describe, expect, it } from 'vitest';
import { zstdCompressSync } from 'node:zlib';
import { BANDS, ENCRYPTED_PARAMS, ENDPOINTS, PROFILE_FIELDS } from '../src/contract';
import { detect } from '../src/classify';
import { derive, features, type Profile } from '../src/compute';
import { createSession } from '../src/he';
import { plan, type Computation } from '../src/planner';
import { riskPlain, scoreBands } from '../src/scoring';
import { syntheticProfile } from '../src/synthetic';
import { validateOutbound } from '../src/validate';
import { verhoeffCheckDigit, verhoeffValid } from '../src/verhoeff';
import { handleDerived } from '../server/handler';
import { handleEncrypted } from '../server/encrypted';

const SEED = Number(process.env.FUZZ_SEED ?? 20261205);
const RUNS = Number(process.env.FUZZ_RUNS ?? 300);
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Runs prop(r, i) RUNS times with a per-property seed; reports the failing seed and case index. */
function forAll(name: string, prop: (r: () => number, i: number) => void, runs = RUNS) {
  const seed = SEED ^ [...name].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 7);
  const r = rng(seed);
  for (let i = 0; i < runs; i++) {
    try { prop(r, i); } catch (e) { throw new Error(`property "${name}" failed at case ${i} (FUZZ_SEED=${SEED}): ${(e as Error).message}`); }
  }
}
const pick = <T,>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

// Adversarial JSON-ish values: boundary numbers, prototype keys, unicode, long strings, deep nesting.
const NASTY_STRINGS = ['', ' ', '__proto__', 'constructor', 'toString', '\u0000', '\ud800', '😀', '<script>', '../../etc/passwd', '%00', 'a'.repeat(5000), '1e400', 'NaN'];
const NASTY_NUMBERS = [0, -0, 1, -1, 6, 5, 360, 361, 7.5, 2 ** 53, -(2 ** 53), Number.MAX_VALUE, Number.MIN_VALUE, 1e-300];
function value(r: () => number, depth = 0): unknown {
  const k = int(r, 0, depth > 3 ? 4 : 7);
  switch (k) {
    case 0: return null;
    case 1: return r() < 0.5;
    case 2: return pick(r, NASTY_NUMBERS);
    case 3: return pick(r, NASTY_STRINGS);
    case 4: return pick(r, Object.values(BANDS).flat());
    case 5: return Array.from({ length: int(r, 0, 4) }, () => value(r, depth + 1));
    default: return obj(r, depth + 1);
  }
}
function obj(r: () => number, depth = 0): Record<string, unknown> {
  const keys = [...Object.keys(BANDS), 'tenureMonths', ...NASTY_STRINGS.slice(0, 6), ...PROFILE_FIELDS.map((f) => f.key)];
  const o: Record<string, unknown> = {};
  for (let n = int(r, 0, 7); n > 0; n--) Object.defineProperty(o, pick(r, keys), { value: value(r, depth), enumerable: true, configurable: true, writable: true });
  return o;
}
const validBody = (r: () => number) => ({
  dtiBand: pick(r, BANDS.dtiBand), incomeBand: pick(r, BANDS.incomeBand), ageBand: pick(r, BANDS.ageBand), loanBand: pick(r, BANDS.loanBand), tenureBand: pick(r, BANDS.tenureBand),
});
const profile = (r: () => number): Profile => ({
  dob: `${int(r, 1926, 2007)}-${String(int(r, 1, 12)).padStart(2, '0')}-${String(int(r, 1, 28)).padStart(2, '0')}`,
  monthlyIncome: int(r, 1, 2e6), monthlyDebt: int(r, 0, 2e6), loanAmount: int(r, 1, 5e7), tenureMonths: int(r, 6, 360),
});

describe('contract validation (properties)', () => {
  it('never throws, and accepts only the exact contract shape', () => {
    forAll('validate-shape', (r) => {
      const p = r() < 0.3 ? { ...validBody(r), ...(r() < 0.5 ? obj(r) : {}) } : value(r);
      const v = validateOutbound('/api/derived', p);
      if (!v.ok) return;
      const o = p as Record<string, unknown>;
      expect(Object.keys(o).sort()).toEqual([...ENDPOINTS['/api/derived']].sort());
      for (const [k, bands] of Object.entries(BANDS)) expect(bands).toContain(o[k]);
    });
  });
  it('every well-formed bands body is accepted (no false refusals)', () => {
    forAll('validate-valid', (r) => expect(validateOutbound('/api/derived', validBody(r)).errors).toEqual([]));
  });
  it('a synthetic identifier anywhere in the payload is always refused', () => {
    forAll('validate-identifier', (r, i) => {
      const s = syntheticProfile(i + 1) as Record<string, string>;
      const id = s[pick(r, ['pan', 'aadhaar', 'mobile', 'email', 'ifsc', 'pincode', 'dob'])]!;
      const body: Record<string, unknown> = { ...validBody(r) };
      body[pick(r, [...Object.keys(body), 'note'])] = r() < 0.5 ? id : `x ${id} y`;
      expect(validateOutbound('/api/derived', body).ok).toBe(false);
      expect(validateOutbound('/api/encrypted', body).ok).toBe(false);
    });
  });
  it('unknown endpoints are refused whatever the payload', () => {
    forAll('validate-endpoint', (r) => expect(validateOutbound(pick(r, ['/api/profile', '', '/api/derived/', '/API/DERIVED', '__proto__']), validBody(r)).ok).toBe(false));
  });
});

describe('derived representation (properties)', () => {
  it('derive() always yields a contract body that contains no exact money figure', () => {
    forAll('derive-minimal', (r) => {
      const p = profile(r);
      const d = derive(p, new Date('2026-12-05T00:00:00Z'));
      expect(validateOutbound('/api/derived', d).errors).toEqual([]);
      const s = JSON.stringify(d);
      for (const v of [p.monthlyIncome, p.monthlyDebt, p.loanAmount]) if (v >= 1000) expect(s).not.toContain(String(v));
    });
  });
  it('the server policy is monotone: a worse DTI or larger loan never earns a better rate', () => {
    forAll('score-monotone', (r) => {
      const b = validBody(r);
      const worse = { ...b, dtiBand: BANDS.dtiBand[Math.min(3, BANDS.dtiBand.indexOf(b.dtiBand) + 1)]!, loanBand: BANDS.loanBand[Math.min(3, BANDS.loanBand.indexOf(b.loanBand) + 1)]! };
      expect(scoreBands(worse).rateLow).toBeGreaterThanOrEqual(scoreBands(b).rateLow);
    });
  });
});

describe('planner (properties)', () => {
  const keys = [...PROFILE_FIELDS.map((f) => f.key), 'unknownField'];
  const sensitive = (k: string) => PROFILE_FIELDS.find((f) => f.key === k)?.sensitive ?? true;
  it('never routes sensitive input anywhere the policy forbids, and never goes remote offline', () => {
    forAll('planner-policy', (r) => {
      const c: Computation = { id: 'x', title: 'x', needs: keys.filter(() => r() < 0.3), derivable: r() < 0.5, serverOnlyPolicy: r() < 0.6, linear: r() < 0.5 };
      const ctx = { online: r() < 0.5, he: r() < 0.5 };
      const d = plan(c, ctx);
      const anySensitive = c.needs.some(sensitive);
      expect(d.reason.length).toBeGreaterThan(5);
      if (!ctx.online) expect(d.where.startsWith('REMOTE')).toBe(false);
      if (d.where === 'REMOTE_PUBLIC') expect(anySensitive).toBe(false);
      if (d.where === 'REMOTE_DERIVED') expect(c.derivable).toBe(true);
      if (d.where === 'REMOTE_ENCRYPTED') expect(c.linear && ctx.he && !c.derivable).toBe(true);
      if (!c.serverOnlyPolicy) expect(d.where).toBe('LOCAL');
      if (c.serverOnlyPolicy) expect(d.where).not.toBe('LOCAL'); // server policy is never faked with a local estimate
      if (d.where === 'QUEUED') expect(ctx.online).toBe(false);
    });
  });
});

describe('detectors and checksums (properties)', () => {
  it('Verhoeff: an appended check digit always validates; any single-digit change or adjacent swap is caught', () => {
    forAll('verhoeff', (r) => {
      const body = Array.from({ length: 11 }, () => int(r, 0, 9)).join('');
      const full = body + verhoeffCheckDigit(body);
      expect(verhoeffValid(full)).toBe(true);
      const i = int(r, 0, 11), d = (Number(full[i]) + int(r, 1, 9)) % 10;
      expect(verhoeffValid(full.slice(0, i) + d + full.slice(i + 1))).toBe(false);
      const j = int(r, 0, 10);
      if (full[j] !== full[j + 1]) expect(verhoeffValid(full.slice(0, j) + full[j + 1] + full[j] + full.slice(j + 2))).toBe(false);
    });
  });
  it('detect() never throws and stays fast on random text up to the contract size limit', () => {
    const alphabet = 'aA0 9@._-+Z\n€😀';
    forAll('detect-fuzz', (r) => {
      const s = Array.from({ length: int(r, 0, 1024) }, () => alphabet[int(r, 0, alphabet.length - 1)]).join('');
      const t = performance.now();
      expect(Array.isArray(detect(s))).toBe(true);
      expect(performance.now() - t).toBeLessThan(50);
    });
  });
});

describe('server handlers (fuzz)', () => {
  it('/api/derived: random and truncated bodies never throw; 200 only for a contract body', () => {
    forAll('server-derived', (r) => {
      const good = JSON.stringify(validBody(r));
      const raw = pick(r, [good, good.slice(0, int(r, 0, good.length)), JSON.stringify(value(r)), String.fromCharCode(...Array.from({ length: int(r, 0, 64) }, () => int(r, 0, 0xffff)))]);
      const out = handleDerived(raw);
      expect([200, 400, 422]).toContain(out.status);
      if (out.status === 200) expect(validateOutbound('/api/derived', JSON.parse(raw)).ok).toBe(true);
    });
  });
  it('/api/encrypted: mutated real ciphertexts are refused or computed on, never crash, and the server stays usable', async () => {
    const s = await createSession();
    const x = features({ dob: '1990-05-05', monthlyIncome: 87431, monthlyDebt: 23917, loanAmount: 612345, tenureMonths: 60 }, new Date('2026-12-05'));
    const { params, ct } = s.encrypt(x);
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const r = rng(SEED);
    const statuses: number[] = [];
    for (let i = 0; i < Math.max(20, RUNS / 10); i++) {
      // SEAL header (first 24 chars), then the zstd frame header and first blocks, are where parsers are weakest.
      const chars = [...ct];
      for (let n = int(r, 1, 8); n > 0; n--) { const p = r(); const at = p < 0.3 ? int(r, 0, 24) : p < 0.8 ? int(r, 24, 2000) : int(r, 0, chars.length - 3); chars[at] = B64[int(r, 0, 63)]!; }
      const out = await handleEncrypted(JSON.stringify({ params, ct: chars.join('') }));
      expect([200, 422]).toContain(out.status);
      statuses.push(out.status);
    }
    const ok = await handleEncrypted(JSON.stringify({ params, ct }));
    expect(ok.status).toBe(200);
    expect(Math.abs(s.decrypt(ok.body as never).score - riskPlain(x))).toBeLessThan(1e-6);
    console.log(`ciphertext fuzz: ${statuses.filter((c) => c === 422).length} refused, ${statuses.filter((c) => c === 200).length} computed on (body corruption is not detectable without integrity, by design)`);
  }, 120_000);
  it('/api/encrypted: a zstd bomb with a valid SEAL header is refused before it reaches SEAL', async () => {
    const z = zstdCompressSync(Buffer.alloc(50_000_000));
    const total = 16 + z.length + ((3 - ((16 + z.length) % 3)) % 3);
    const body = Buffer.alloc(total); z.copy(body, 16);
    body.set([0x5e, 0xa1, 16, 4, 1, 2, 0, 0]); body.writeUInt32LE(total, 8);
    const ct = body.toString('base64');
    expect(validateOutbound('/api/encrypted', { params: ENCRYPTED_PARAMS, ct }).ok).toBe(true); // passes the shared header gate...
    const out = await handleEncrypted(JSON.stringify({ params: ENCRYPTED_PARAMS, ct }));
    expect(out).toEqual({ status: 422, body: { error: ['ct does not decompress to a ciphertext of the agreed size'] } }); // ...stopped by the inflate cap
  });
});

describe('encrypted score (properties)', () => {
  it('matches the plaintext reference within 1e-6 across the whole accepted input range', async () => {
    const s = await createSession();
    const r = rng(SEED + 1);
    for (let i = 0; i < Math.max(10, RUNS / 15); i++) {
      const p = profile(r);
      if (r() < 0.2) { p.monthlyIncome = 1e9; p.monthlyDebt = 1e9; p.loanAmount = 1e9; } // the form's upper limit
      const x = features(p, new Date('2026-12-05'));
      const res = await handleEncrypted(JSON.stringify(s.encrypt(x)));
      expect(res.status).toBe(200);
      const err = Math.abs(s.decrypt(res.body as never).score - riskPlain(x));
      expect(err, `case ${i} (FUZZ_SEED=${SEED}) x=${x.join(',')}`).toBeLessThan(1e-6);
    }
  }, 120_000);
});
