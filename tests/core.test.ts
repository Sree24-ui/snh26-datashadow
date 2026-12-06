import { describe, expect, it } from 'vitest';
import { verhoeffCheckDigit, verhoeffValid } from '../src/verhoeff';
import { classifyField, detect } from '../src/classify';
import { ageBand, derive, dtiBand, emi, incomeBand, loanBand } from '../src/compute';
import { validateOutbound } from '../src/validate';
import { COMPUTATIONS, plan } from '../src/planner';
import { scoreBands } from '../src/scoring';
import { syntheticProfile } from '../src/synthetic';
import { handleDerived } from '../server/handler';

describe('verhoeff', () => {
  it('matches the published check digit for 236 and rejects a typo', () => {
    expect(verhoeffCheckDigit('236')).toBe(3);
    expect(verhoeffValid('2363')).toBe(true);
    expect(verhoeffValid('2364')).toBe(false);
  });
});

describe('detectors', () => {
  const p = syntheticProfile(7);
  it('finds every synthetic identifier', () => {
    const ids = detect(`${p.pan} ${p.aadhaar} ${p.mobile} ${p.email} ${p.ifsc} ${p.pincode} ${p.dob}`).map((d) => d.id);
    for (const id of ['pan', 'aadhaar', 'mobile', 'email', 'ifsc', 'pincode', 'dob']) expect(ids).toContain(id);
  });
  it('ignores a 12-digit number that fails Verhoeff', () => {
    const bad = p.aadhaar.slice(0, 11) + ((Number(p.aadhaar[11]) + 1) % 10);
    expect(detect(bad).map((d) => d.id)).not.toContain('aadhaar');
  });
  it('treats unknown fields as sensitive and public values with identifiers as sensitive', () => {
    expect(classifyField('favouriteColour', 'blue').sensitive).toBe(true);
    expect(classifyField('tenureMonths', '60').sensitive).toBe(false);
    expect(classifyField('tenureMonths', p.mobile).sensitive).toBe(true);
  });
});

describe('derived representation', () => {
  it('bands sit on the right side of every boundary', () => {
    expect(dtiBand(100, 17)).toBe('<18%'); expect(dtiBand(100, 18)).toBe('18-25%');
    expect(dtiBand(100, 24)).toBe('18-25%'); expect(dtiBand(100, 25)).toBe('25-33%');
    expect(dtiBand(100, 32)).toBe('25-33%'); expect(dtiBand(100, 33)).toBe('33%+');
    expect(dtiBand(0, 0)).toBe('33%+');
    expect(incomeBand(54_999)).toBe('<55k'); expect(incomeBand(115_000)).toBe('115k+');
    expect(loanBand(399_999)).toBe('<4L'); expect(loanBand(1_100_000)).toBe('11L+');
    const now = new Date('2026-12-01T00:00:00Z');
    expect(ageBand('1995-12-02', now)).toBe('18-30'); expect(ageBand('1995-12-01', now)).toBe('31-39');
  });
  it('derive() output passes the contract and contains no raw figure', () => {
    const d = derive({ dob: '1990-05-05', monthlyIncome: 87431, monthlyDebt: 23917, loanAmount: 612345, tenureMonths: 60 }, new Date('2026-12-01'));
    expect(validateOutbound('/api/derived', d).ok).toBe(true);
    const s = JSON.stringify(d);
    for (const raw of ['87431', '23917', '612345', '1990']) expect(s).not.toContain(raw);
  });
  it('emi matches a hand calculation', () => {
    expect(Math.round(emi(100000, 12, 12))).toBe(8885);
  });
});

describe('contract validation', () => {
  const good = { dtiBand: '<18%', incomeBand: '55-85k', ageBand: '31-39', loanBand: '4-7L', tenureBand: '<=20y' };
  it('accepts the exact shape', () => expect(validateOutbound('/api/derived', good).ok).toBe(true));
  it('rejects extra fields, missing fields, bad bands, bad tenure', () => {
    expect(validateOutbound('/api/derived', { ...good, pan: 'x' }).ok).toBe(false);
    const { tenureBand: _t, ...missing } = good;
    expect(validateOutbound('/api/derived', missing).ok).toBe(false);
    expect(validateOutbound('/api/derived', { ...good, dtiBand: '12%' }).ok).toBe(false);
    expect(validateOutbound('/api/derived', { ...good, tenureBand: 60 }).ok).toBe(false);
    expect(validateOutbound('/api/derived', { ...good, tenureMonths: 60 }).ok).toBe(false); // exact tenure is no longer in the contract
  });
  it('rejects unknown endpoints and non-objects', () => {
    expect(validateOutbound('/api/profile', good).ok).toBe(false);
    expect(validateOutbound('/api/derived', [good]).ok).toBe(false);
    expect(validateOutbound('/api/derived', null).ok).toBe(false);
  });
  it('rejects a contract-shaped body smuggling an identifier in a band value', () => {
    const p = syntheticProfile(3);
    expect(validateOutbound('/api/derived', { ...good, ageBand: p.pan }).ok).toBe(false);
  });
});

describe('planner', () => {
  const by = (id: string) => COMPUTATIONS.find((c) => c.id === id)!;
  it('decides per computation, with a reason', () => {
    expect(plan(by('emi'), { online: true }).where).toBe('LOCAL');
    expect(plan(by('validate-ids'), { online: true }).where).toBe('LOCAL');
    expect(plan(by('eligibility'), { online: true }).where).toBe('REMOTE_DERIVED');
    expect(plan(by('kyc-lookup'), { online: true }).where).toBe('DENY');
    for (const c of COMPUTATIONS) expect(plan(c, { online: true }).reason.length).toBeGreaterThan(10);
  });
  it('queues the policy request offline instead of estimating it locally', () => {
    const d = plan(by('eligibility'), { online: false });
    expect(d.where).toBe('QUEUED'); // no fabricated local estimate: the policy is the server's
  });
  it('still denies the non-derivable computation offline (no silent downgrade to sending)', () => {
    expect(plan(by('kyc-lookup'), { online: false }).where).toBe('DENY');
  });
});

describe('server', () => {
  const good = { dtiBand: '<18%', incomeBand: '115k+', ageBand: '31-39', loanBand: '<4L', tenureBand: '<=20y' };
  it('scores a contract body and orders risk sensibly', () => {
    const best = scoreBands(good as never), worst = scoreBands({ ...good, dtiBand: '33%+', incomeBand: '<55k', loanBand: '11L+', tenureBand: '>20y' } as never);
    expect(best.eligibility).toBe('likely'); expect(worst.eligibility).toBe('unlikely');
    expect(worst.rateLow).toBeGreaterThan(best.rateLow);
  });
  it('rejects non-contract bodies with 422 and bad json with 400', () => {
    expect(handleDerived(JSON.stringify({ ...good, pan: 'ABCDE1234F' })).status).toBe(422);
    expect(handleDerived('{nope').status).toBe(400);
    expect(handleDerived(JSON.stringify(good)).status).toBe(200);
  });
});
