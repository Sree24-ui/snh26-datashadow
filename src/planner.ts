import { PROFILE_FIELDS } from './contract.js';

export type Where = 'LOCAL' | 'REMOTE_DERIVED' | 'REMOTE_ENCRYPTED' | 'REMOTE_PUBLIC' | 'DENY';
export interface Computation {
  id: string;
  title: string;
  needs: string[];              // profile field keys the computation reads
  derivable: boolean;           // can the server's part be done from contract bands alone?
  serverOnlyPolicy: boolean;    // does it need data the browser does not have (bank policy table)?
  linear?: boolean;             // a linear function of its inputs, so it can run on ciphertext
}
export interface Context { online: boolean; he?: boolean }
export interface Decision { where: Where; reason: string; fallback?: 'LOCAL_PROVISIONAL' }

const isSensitive = (k: string) => PROFILE_FIELDS.find((f) => f.key === k)?.sensitive ?? true;

/** Policy-driven and explainable: the reason string is rendered in the UI. */
export function plan(c: Computation, ctx: Context): Decision {
  const sensitive = c.needs.filter(isSensitive);
  if (!c.serverOnlyPolicy) {
    return { where: 'LOCAL', reason: sensitive.length ? `reads ${sensitive.length} sensitive field(s) and needs nothing the server holds` : 'needs nothing the server holds' };
  }
  if (sensitive.length === 0) return ctx.online
    ? { where: 'REMOTE_PUBLIC', reason: 'uses only public fields and server policy' }
    : { where: 'LOCAL', reason: 'offline: public-only input, using the bundled estimate', fallback: 'LOCAL_PROVISIONAL' };
  if (!c.derivable && c.linear && ctx.he) return ctx.online
    ? { where: 'REMOTE_ENCRYPTED', reason: 'needs server policy on your exact figures; it is linear, so the server can compute on ciphertext and never sees the numbers' }
    : { where: 'DENY', reason: 'offline: needs the server and has no derived form, so it waits. Nothing is sent in the clear' };
  if (!c.derivable) return { where: 'DENY', reason: `needs ${sensitive.join(', ')} with no contract-approved derived form` };
  return ctx.online
    ? { where: 'REMOTE_DERIVED', reason: `needs server policy; sends only bands derived from ${sensitive.length} sensitive field(s)` }
    : { where: 'LOCAL', reason: 'offline: showing a provisional local estimate; the derived request is queued', fallback: 'LOCAL_PROVISIONAL' };
}

export const COMPUTATIONS: Computation[] = [
  { id: 'validate-ids', title: 'Check PAN / Aadhaar / IFSC formats', needs: ['pan', 'aadhaar', 'ifsc', 'mobile', 'email', 'pincode'], derivable: false, serverOnlyPolicy: false },
  { id: 'emi', title: 'EMI and affordability for your exact figures', needs: ['monthlyIncome', 'monthlyDebt', 'loanAmount', 'tenureMonths'], derivable: false, serverOnlyPolicy: false },
  { id: 'eligibility', title: 'Eligibility band and rate range (bank policy)', needs: ['monthlyIncome', 'monthlyDebt', 'loanAmount', 'dob', 'tenureMonths'], derivable: true, serverOnlyPolicy: true },
  { id: 'risk-score', title: 'Risk score on your exact figures (encrypted)', needs: ['monthlyIncome', 'monthlyDebt', 'loanAmount', 'dob', 'tenureMonths'], derivable: false, serverOnlyPolicy: true, linear: true },
  { id: 'kyc-lookup', title: 'Look up name against a KYC registry', needs: ['fullName', 'pan'], derivable: false, serverOnlyPolicy: true },
];
