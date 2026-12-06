// Benchmarks: (1) utility vs granularity, (2) latency + bytes, (3) hash recoverability.
// Run: npm run bench   (needs no browser; node-seal runs in node, so crypto timings are node, not browser)
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { start } from '../server/dev';
import { createSession, getHE } from '../src/he';
import { derive, features, type Profile } from '../src/compute';
import { RISK_THRESHOLDS, riskPlain } from '../src/scoring';
import { riskLabel as label } from '../src/decision';
const riskLabel = (s: number) => label(s, RISK_THRESHOLDS);
import { syntheticProfile } from '../src/synthetic';

const NOW = new Date('2026-12-02T00:00:00Z');
const toProfile = (seed: number): Profile => {
  const s = syntheticProfile(seed);
  return { dob: s.dob, monthlyIncome: +s.monthlyIncome, monthlyDebt: +s.monthlyDebt, loanAmount: +s.loanAmount, tenureMonths: +s.tenureMonths };
};
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!; };
const ms = (n: number) => Math.round(n * 100) / 100;
/** Full distribution, not one percentile. p99 only when n >= 100 (with fewer samples it is just the max). */
const stats = (a: number[]) => {
  const mean = a.reduce((x, y) => x + y, 0) / a.length;
  const sd = Math.sqrt(a.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, a.length - 1));
  return { n: a.length, min: ms(Math.min(...a)), p50: ms(pct(a, 50)), p90: ms(pct(a, 90)), p95: ms(pct(a, 95)), ...(a.length >= 100 ? { p99: ms(pct(a, 99)) } : {}), max: ms(Math.max(...a)), mean: ms(mean), sd: ms(sd) };
};

// ---------- 1. utility vs granularity ----------
// Ground truth = the exact linear risk label (what the encrypted path computes from raw values).
// A banded request reveals only each feature's bin. Utility = the best ANY server policy could do
// from those bins. tableAgreement: majority exact-label per bin-tuple learned on one half, scored on the
// other (falls at fine bins only because cells go sparse). modelAgreement: server applies its own model to bin means. Bins are equal-frequency (quantile), so
// resolution is not wasted on empty ranges. Privacy proxy = share of people who are unique on their tuple.
function utility(n: number) {
  const xs = Array.from({ length: n }, (_, i) => features(toProfile(i + 1), NOW));
  const exact = xs.map((x) => riskLabel(riskPlain(x)));
  const balance = Object.fromEntries(['low', 'medium', 'high'].map((l) => [l, +(exact.filter((e) => e === l).length / n).toFixed(4)]));
  const train = (i: number) => i % 2 === 0;
  const trainX = xs.filter((_, i) => train(i));
  const edgesFor = (k: number) => [0, 1, 2, 3, 4].map((j) => {
    const col = trainX.map((x) => x[j]!).sort((a, b) => a - b);
    return Array.from({ length: k - 1 }, (_, q) => col[Math.floor(((q + 1) / k) * col.length)]!);
  });
  const binOf = (v: number, e: number[]) => e.filter((t) => v >= t).length;
  const score = (keys: string[], binsPerFeature: number | string, ) => {
    const cells = new Map<string, Record<string, number>>();
    const global: Record<string, number> = {};
    keys.forEach((key, i) => {
      if (!train(i)) return;
      const c = (cells.get(key) ?? {}) as Record<string, number>;
      c[exact[i]!] = (c[exact[i]!] ?? 0) + 1; cells.set(key, c);
      global[exact[i]!] = (global[exact[i]!] ?? 0) + 1;
    });
    const top = (c: Record<string, number>) => Object.entries(c).sort((a, b) => b[1] - a[1])[0]![0];
    const fallback = top(global);
    let agree = 0, tested = 0, unseen = 0;
    const sizes = new Map<string, number>();
    keys.forEach((key) => sizes.set(key, (sizes.get(key) ?? 0) + 1));
    keys.forEach((key, i) => {
      if (train(i)) return;
      tested++;
      const c = cells.get(key);
      if (!c) unseen++;
      if ((c ? top(c) : fallback) === exact[i]) agree++;
    });
    const perPerson = keys.map((k) => sizes.get(k)!);
    return {
      binsPerFeature, tableAgreement: +(agree / tested).toFixed(4), unseenCellShare: +(unseen / tested).toFixed(4),
      uniqueShare: +(perPerson.filter((s) => s === 1).length / n).toFixed(4), medianGroupSize: pct(perPerson, 50),
    };
  };
  // modelAgreement: the server applies its own model to each bin's training mean (no table, so no sparsity).
  const rows = [1, 2, 3, 4, 6, 8, 16, 32].map((k) => {
    const e = edgesFor(k);
    const bins = xs.map((x) => x.map((v, j) => binOf(v, e[j]!)));
    const sum = [0, 1, 2, 3, 4].map(() => new Array<number>(k).fill(0)), cnt = [0, 1, 2, 3, 4].map(() => new Array<number>(k).fill(0));
    bins.forEach((b, i) => { if (train(i)) b.forEach((bi, j) => { sum[j]![bi]! += xs[i]![j]!; cnt[j]![bi]!++; }); });
    const rep = (j: number, bi: number) => (cnt[j]![bi]! ? sum[j]![bi]! / cnt[j]![bi]! : 0);
    let ok = 0, tested = 0;
    bins.forEach((b, i) => { if (train(i)) return; tested++; if (riskLabel(riskPlain(b.map((bi, j) => rep(j, bi)))) === exact[i]) ok++; });
    return { ...score(bins.map((b) => b.join(',')), k), modelAgreement: +(ok / tested).toFixed(4) };
  });
  // the bands the app really sends (4 bands each, tenure as over/under 20 years)
  const shipped = score(Array.from({ length: n }, (_, i) => Object.values(derive(toProfile(i + 1), NOW)).join(',')), 'shipped (4 bands x4, tenure over/under 20y)');
  const exactRow = { binsPerFeature: 'exact (encrypted path: see latency.encrypted.labelAgreement, measured)', tableAgreement: null, modelAgreement: null, unseenCellShare: 0, uniqueShare: 1, medianGroupSize: 1 };
  assert.ok(Object.values(balance).filter((v) => v > 0.02).length >= 2, 'degenerate label balance makes agreement meaningless');
  assert.ok(Math.abs(rows[0]!.tableAgreement - Math.max(...Object.values(balance))) < 0.02, 'k=1 must equal the majority-class baseline');
  return { n, labelBalance: balance, majorityBaseline: Math.max(...Object.values(balance)), rows: [...rows, shipped, exactRow] };
}

// ---------- 2. latency + bytes (localhost, so this is compute + serialisation, not WAN) ----------
async function latency() {
  const srv = await start(0);
  const base = `http://localhost:${srv.port}`;
  const post = async (path: string, body: string) => {
    const t = performance.now();
    const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const text = await r.text();
    assert.equal(r.status, 200, `${path} -> ${r.status} ${text.slice(0, 120)}`);
    return { ms: performance.now() - t, text };
  };
  try {
    // derived path
    const dBodies = Array.from({ length: 1000 }, (_, i) => JSON.stringify(derive(toProfile(i + 1), NOW)));
    for (let i = 0; i < 20; i++) await post('/api/derived', dBodies[i]!);
    const dRuns = [];
    for (const b of dBodies) dRuns.push(await post('/api/derived', b));
    const dMs = dRuns.map((r) => r.ms);

    // encrypted path
    let t = performance.now();
    await getHE();
    const sealInitMs = performance.now() - t; // cold: compile + instantiate the SEAL WASM module, build the context
    t = performance.now();
    const sess = await createSession();
    const keygenMs = performance.now() - t; // key pair on an already-initialised module
    const eRuns: { enc: number; rtt: number; dec: number; reqB: number; respB: number; reqGz: number; respGz: number; err: number; sameLabel: number }[] = [];
    const WARMUP = 20, N_ENC = 200;
    for (let i = 0; i < WARMUP + N_ENC; i++) {
      const x = features(toProfile(i + 1), NOW);
      t = performance.now();
      const req = JSON.stringify(sess.encrypt(x));
      const enc = performance.now() - t;
      const r = await post('/api/encrypted', req);
      t = performance.now();
      const { score } = sess.decrypt(JSON.parse(r.text));
      const dec = performance.now() - t;
      if (i < WARMUP) continue; // warm-up: JIT and WASM tier-up; every later sample is kept (no outlier trimming)
      eRuns.push({ enc, rtt: r.ms, dec, reqB: Buffer.byteLength(req), respB: Buffer.byteLength(r.text), reqGz: gzipSync(req).length, respGz: gzipSync(r.text).length, err: Math.abs(score - riskPlain(x)), sameLabel: riskLabel(score) === riskLabel(riskPlain(x)) ? 1 : 0 });
    }
    const col = (k: keyof (typeof eRuns)[number]) => eRuns.map((r) => r[k]);
    const tot = eRuns.map((r) => r.enc + r.rtt + r.dec);
    const rawBytes = Buffer.byteLength(JSON.stringify(syntheticProfile(1)));

    // Concurrency: K encrypted requests in flight at once against one server process. Node runs the SEAL work on one
    // thread, so this shows queueing (wall time grows ~linearly with K), not parallel speed-up.
    const concurrency = [];
    const body = JSON.stringify(sess.encrypt(features(toProfile(1), NOW)));
    for (const k of [1, 4, 16]) {
      const t0 = performance.now();
      const lat = await Promise.all(Array.from({ length: k }, () => post('/api/encrypted', body).then((r) => r.ms)));
      concurrency.push({ inFlight: k, wallMs: ms(performance.now() - t0), perRequest: stats(lat) });
    }

    const out = {
      note: 'localhost, node runtime: compute + serialisation only. Add your real network RTT; browser WASM will differ. Times in ms; every post-warm-up sample is kept.',
      derived: { roundTrip: stats(dMs), warmup: 20, requestBytes: Buffer.byteLength(dBodies[0]!), responseBytes: Buffer.byteLength(dRuns[0]!.text) },
      encrypted: {
        coldStart: { sealInitMs: ms(sealInitMs), keygenMs: ms(keygenMs) }, warmup: WARMUP,
        encrypt: stats(col('enc')), roundTrip: stats(col('rtt')), decrypt: stats(col('dec')), total: stats(tot),
        requestBytes: col('reqB')[0], responseBytes: col('respB')[0], requestGzipBytes: col('reqGz')[0], responseGzipBytes: col('respGz')[0],
        bytesRatioVsBands: Math.round(col('reqB')[0]! / Buffer.byteLength(dBodies[0]!)),
        maxAbsScoreErr: Math.max(...col('err')),
        labelAgreement: col('sameLabel').reduce((a, b) => a + b, 0) / eRuns.length, // decrypted label == plaintext label, measured
      },
      concurrency,
      rawProfileBytesForReference: rawBytes,
    };
    assert.ok(out.encrypted.maxAbsScoreErr < 1e-4, 'encrypted score drifted from plaintext');
    return out;
  } finally { await srv.close(); }
}

// ---------- 3. hash recoverability: "just hash it" does not protect low-entropy identifiers ----------
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
function hashing() {
  const secs = (f: () => void) => { const t = performance.now(); f(); return (performance.now() - t) / 1000; };
  // measured single-thread rate
  const N = 400_000;
  const rateSecs = secs(() => { for (let i = 0; i < N; i++) sha(String(i)); });
  const rate = N / rateSecs;

  const pin = '560034', dob = '1991-07-14';
  const pinHash = sha(pin), dobHash = sha(dob);
  let pinFound = '', dobFound = '';
  const pinSecs = secs(() => { for (let i = 100000; i <= 999999; i++) if (sha(String(i)) === pinHash) { pinFound = String(i); break; } });
  const dobSecs = secs(() => {
    for (let d = Date.UTC(1950, 0, 1); d <= Date.UTC(2010, 11, 31); d += 86400000) { const s = new Date(d).toISOString().slice(0, 10); if (sha(s) === dobHash) { dobFound = s; break; } }
  });
  assert.equal(pinFound, pin); assert.equal(dobFound, dob);

  // extrapolation from the measured rate (valid-format search space sizes)
  const space = { 'Indian mobile (6-9 + 9 digits)': 4e9, 'Aadhaar (first digit 2-9, check digit derived)': 8e10, 'PAN (AAAAA9999A)': 26 ** 6 * 1e4 };
  const worst = Object.fromEntries(Object.entries(space).map(([k, v]) => [k, { space: v, worstCaseHours: +(v / rate / 3600).toFixed(2) }]));
  return {
    note: 'unsalted SHA-256, single thread, this machine. Extrapolated rows are space/rate, not measured searches.',
    measuredHashesPerSec: Math.round(rate),
    recovered: { pincode: { candidates: 900000, seconds: +pinSecs.toFixed(3) }, dob: { candidates: 22280, seconds: +dobSecs.toFixed(3) } },
    extrapolated: worst,
  };
}

const utilityR = utility(60_000);
const latencyR = await latency();
const hashR = hashing();
const report = { generated: new Date().toISOString(), utility: utilityR, latency: latencyR, hashing: hashR };
mkdirSync('bench/out', { recursive: true });
writeFileSync('bench/out/report.json', JSON.stringify(report, null, 2));
console.log('label balance', utilityR.labelBalance);
console.table(utilityR.rows);
console.log('derived', latencyR.derived);
console.log('encrypted', JSON.stringify(latencyR.encrypted, null, 1));
console.log('concurrency', JSON.stringify(latencyR.concurrency));
console.log('hashing', JSON.stringify(hashR, null, 1));
console.log('PASS (assertions held); report -> bench/out/report.json');
