import { verhoeffCheckDigit } from './verhoeff.js';

/** Seeded synthetic profile. Every identifier passes its format/checksum, so detectors fire on it. */
export function syntheticProfile(seed = 1) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + int(0, 25))).join('');
  const digits = (n: number, first = 0) => String(int(first, 9)) + Array.from({ length: n - 1 }, () => int(0, 9)).join('');
  const a11 = digits(11, 2);
  const names = ['Aarav Menon', 'Isha Kulkarni', 'Rohan Iyer', 'Meera Nair', 'Kabir Deshpande'];
  const income = int(30, 140) * 1000 + int(11, 989);
  const tenure = int(12, 84);
  return {
    fullName: names[int(0, names.length - 1)]!,
    dob: `${int(1972, 2003)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`,
    mobile: String(int(6, 9)) + digits(9),
    email: `${letters(6).toLowerCase()}${int(10, 99)}@example.test`,
    pan: letters(5) + digits(4, 1) + letters(1),
    aadhaar: a11 + verhoeffCheckDigit(a11),
    ifsc: letters(4) + '0' + letters(2) + digits(4),
    pincode: String(int(1, 9)) + digits(5),
    monthlyIncome: String(income),
    monthlyDebt: String(Math.round(income * (0.1 + rnd() * 0.3))),
    loanAmount: String(Math.round(income * tenure * (0.1 + rnd() * 0.2) / 1000) * 1000 + int(101, 997)),
    tenureMonths: String(tenure),
  };
}
