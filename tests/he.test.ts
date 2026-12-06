import { describe, expect, it } from 'vitest';
import { createSession } from '../src/he';
import { features } from '../src/compute';
import { RISK_THRESHOLDS, riskPlain } from '../src/scoring';
import { riskLabel as label } from '../src/decision';
const riskLabel = (s: number) => label(s, RISK_THRESHOLDS);
import { validateOutbound } from '../src/validate';
import { handleEncrypted } from '../server/encrypted';
import { syntheticProfile } from '../src/synthetic';
import { ENCRYPTED_PARAMS } from '../src/contract';
import { applyWeights, healthCheckHE } from '../src/he';

const profile = () => { const p = syntheticProfile(5); return { dob: p.dob, monthlyIncome: +p.monthlyIncome, monthlyDebt: +p.monthlyDebt, loanAmount: +p.loanAmount, tenureMonths: +p.tenureMonths }; };

describe('encrypted risk score', () => {
  it('round-trips through the server and matches the plaintext reference', async () => {
    const x = features(profile(), new Date('2026-12-01'));
    const he = await createSession();
    const req = he.encrypt(x);
    expect(validateOutbound('/api/encrypted', req).ok).toBe(true);
    expect(JSON.stringify(req)).not.toContain(String(profile().monthlyIncome));
    const res = await handleEncrypted(JSON.stringify(req));
    expect(res.status).toBe(200);
    const { score } = he.decrypt(res.body as never);
    expect(Math.abs(score - riskPlain(x))).toBeLessThan(1e-4);
    expect(riskLabel(score)).toBe(riskLabel(riskPlain(x)));
  }, 60_000);

  it('server refuses garbage, wrong params and non-contract fields without crashing', async () => {
    const junk = Buffer.from('x'.repeat(2000)).toString('base64');
    expect((await handleEncrypted('not json')).status).toBe(400);
    expect((await handleEncrypted(JSON.stringify({ params: ENCRYPTED_PARAMS, ct: junk }))).status).toBe(422);
    expect((await handleEncrypted(JSON.stringify({ params: 'other', ct: junk }))).status).toBe(422);
    expect((await handleEncrypted(JSON.stringify({ params: ENCRYPTED_PARAMS, ct: junk, pan: 'ABCDE1234F' }))).status).toBe(422);
    expect((await handleEncrypted(JSON.stringify({ params: ENCRYPTED_PARAMS, ct: 'A'.repeat(1_000_000) }))).status).toBe(422);
  }, 60_000);

  it('a different session cannot be mistaken for the first: ciphertexts differ for the same input', async () => {
    const x = features(profile(), new Date('2026-12-01'));
    const a = (await createSession()).encrypt(x).ct, b = (await createSession()).encrypt(x).ct;
    expect(a).not.toBe(b);
  }, 60_000);
  it('server evaluation does not leak WASM heap across requests', async () => {
    const { ct } = (await createSession()).encrypt(features(profile(), new Date('2026-12-01')));
    for (let i = 0; i < 20; i++) await applyWeights(ct, [1, 1, 1, 1, 1]);
    const before = process.memoryUsage().rss;
    for (let i = 0; i < 200; i++) await applyWeights(ct, [1, 1, 1, 1, 1]);
    expect(process.memoryUsage().rss - before).toBeLessThan(60e6); // unfixed code grows ~1 MB per request
  }, 60_000);
  it('health check: a healthy instance passes the canary, and a burst of refusals past the recycle limit never breaks honest requests', async () => {
    const s = await createSession();
    const x = features(profile(), new Date('2026-12-01'));
    const { ct } = s.encrypt(x);
    expect(await healthCheckHE()).toBe('ok');
    const honest = Array.from({ length: 30 }, () => handleEncrypted(JSON.stringify({ params: ENCRYPTED_PARAMS, ct })));
    const checks = Array.from({ length: 120 }, () => healthCheckHE()); // crosses RESET_EVERY (50) twice while honest work is in flight
    const [outs, verdicts] = await Promise.all([Promise.all(honest), Promise.all(checks)]);
    expect(verdicts).toContain('reset');
    for (const o of outs) { expect(o.status).toBe(200); expect(Math.abs(s.decrypt(o.body as never).score - riskPlain(x))).toBeLessThan(1e-6); }
    expect(await healthCheckHE()).toBe('ok');
  }, 120_000);
});
