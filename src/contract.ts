/**
 * The data contract: single source of truth for (a) which profile fields are sensitive and
 * (b) the ONLY shapes allowed to leave the browser. Client guard and server both import this.
 */
export interface FieldDef {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'date';
  sensitive: boolean;
}

export const PROFILE_FIELDS: readonly FieldDef[] = [
  { key: 'fullName', label: 'Full name', kind: 'text', sensitive: true },
  { key: 'dob', label: 'Date of birth', kind: 'date', sensitive: true },
  { key: 'mobile', label: 'Mobile number', kind: 'text', sensitive: true },
  { key: 'email', label: 'Email', kind: 'text', sensitive: true },
  { key: 'pan', label: 'PAN', kind: 'text', sensitive: true },
  { key: 'aadhaar', label: 'Aadhaar', kind: 'text', sensitive: true },
  { key: 'ifsc', label: 'Bank IFSC', kind: 'text', sensitive: true },
  { key: 'pincode', label: 'Pincode', kind: 'text', sensitive: true },
  { key: 'monthlyIncome', label: 'Monthly income (₹)', kind: 'number', sensitive: true },
  { key: 'monthlyDebt', label: 'Monthly loan repayments (₹)', kind: 'number', sensitive: true },
  { key: 'loanAmount', label: 'Loan amount wanted (₹)', kind: 'number', sensitive: true },
  { key: 'tenureMonths', label: 'Tenure (months)', kind: 'number', sensitive: false },
];

export const BANDS = {
  dtiBand: ['<18%', '18-25%', '25-33%', '33%+'],
  incomeBand: ['<55k', '55-85k', '85-115k', '115k+'],
  ageBand: ['18-30', '31-39', '40-47', '48+'],
  loanBand: ['<4L', '4-7L', '7-11L', '11L+'],
  // The policy only asks whether tenure is over 20 years; exact months made 2.5% of profiles unique vs 0.06%.
  tenureBand: ['<=20y', '>20y'],
} as const;

export type DerivedRequest = {
  dtiBand: (typeof BANDS.dtiBand)[number];
  incomeBand: (typeof BANDS.incomeBand)[number];
  ageBand: (typeof BANDS.ageBand)[number];
  loanBand: (typeof BANDS.loanBand)[number];
  tenureBand: (typeof BANDS.tenureBand)[number];
};

export type DerivedResponse = {
  eligibility: 'likely' | 'review' | 'unlikely';
  rateLow: number;
  rateHigh: number;
};

export const MAX_DERIVED_BYTES = 1024; // a real bands body is ~100 bytes

/** Endpoint → allow-list of outbound keys. Anything else is rejected on both sides. */
export const ENDPOINTS = { '/api/derived': Object.keys(BANDS) } as const;

// ---- encrypted path (CKKS via node-seal): only ciphertext leaves, never plaintext figures ----
// One multiply-by-plaintext then one rescale needs exactly one 40-bit level; the last 60-bit prime is SEAL's special prime.
export const ENCRYPTED_PARAMS = 'ckks-n8192-q60.40.60-s40';
export const MAX_CT_B64 = 900_000; // a real ciphertext is ~445 KB; anything bigger is rejected
export type EncryptedRequest = { params: typeof ENCRYPTED_PARAMS; ct: string };
export type EncryptedResponse = { ct: string; bias: number; thresholds: [number, number] };
