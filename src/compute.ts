import { BANDS, type DerivedRequest } from './contract.js';

export interface Profile {
  dob: string; monthlyIncome: number; monthlyDebt: number; loanAmount: number; tenureMonths: number;
}

// Band edges. Equal-frequency on the synthetic population (see bench/bench.ts), rounded to readable numbers.
// ponytail: fit to synthetic data; refit on real applicant data before relying on the utility numbers.
// The first and last bands are open-ended, so out-of-range real values still land somewhere sensible.
export const EDGES = { dti: [0.18, 0.25, 0.33], income: [55_000, 85_000, 115_000], age: [31, 40, 48], loan: [400_000, 700_000, 1_100_000] } as const;
const idx = (v: number, edges: readonly number[]) => edges.filter((e) => v >= e).length;
const pick = <T extends readonly string[]>(bands: T, i: number): T[number] => bands[i]!;

export function dtiBand(income: number, debt: number): DerivedRequest['dtiBand'] {
  return pick(BANDS.dtiBand, idx(income > 0 ? debt / income : 1, EDGES.dti));
}
export function incomeBand(income: number): DerivedRequest['incomeBand'] {
  return pick(BANDS.incomeBand, idx(income, EDGES.income));
}
/** Completed years of age on the user's local calendar date (a UTC date was a day behind in IST before 05:30). */
export const ageYears = (dob: string, now: Date) => {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  const a = now.getFullYear() - y;
  return now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? a - 1 : a;
};
export function ageBand(dob: string, now: Date): DerivedRequest['ageBand'] {
  return pick(BANDS.ageBand, idx(ageYears(dob, now), EDGES.age));
}
export function loanBand(amount: number): DerivedRequest['loanBand'] {
  return pick(BANDS.loanBand, idx(amount, EDGES.loan));
}

/** The minimum representation the server needs: coarse bands only. */
export function derive(p: Profile, now = new Date()): DerivedRequest {
  return {
    dtiBand: dtiBand(p.monthlyIncome, p.monthlyDebt),
    incomeBand: incomeBand(p.monthlyIncome),
    ageBand: ageBand(p.dob, now),
    loanBand: loanBand(p.loanAmount),
    tenureBand: p.tenureMonths > 240 ? '>20y' : '<=20y',
  };
}

/** Standard reducing-balance EMI in rupees. annualPct e.g. 11.5. */
export function emi(principal: number, annualPct: number, months: number): number {
  const r = annualPct / 12 / 100;
  return r === 0 ? principal / months : (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1);
}

/**
 * Normalised numeric features for the encrypted linear score. Money is not capped below the form's own limit
 * (₹1e9), so the score really uses the exact figures; the bounds only stop a hostile value from overflowing CKKS.
 * Largest slot after weighting: 3.0 × 1e4 = 3e4, far inside the ±5e5 the remaining 60-bit prime holds at scale 2^40.
 */
export function features(p: Profile, now = new Date()): number[] {
  const cap = (v: number, hi: number) => Math.min(Math.max(v, 0), hi);
  return [cap(p.monthlyIncome / 1e5, 1e4), cap(p.monthlyDebt / 1e5, 1e4), cap(p.loanAmount / 1e6, 1e3), cap(ageYears(p.dob, now) / 100, 1), cap(p.tenureMonths / 360, 1)];
}
