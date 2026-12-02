import { PROFILE_FIELDS } from './contract.js';
import { verhoeffValid } from './verhoeff.js';

export type DetectorId = 'pan' | 'aadhaar' | 'mobile' | 'ifsc' | 'pincode' | 'email' | 'dob';
export interface Detection { id: DetectorId; match: string }

// Order matters only for display. Each regex is applied globally over free text.
const DETECTORS: { id: DetectorId; re: RegExp; ok?: (m: string) => boolean }[] = [
  { id: 'pan', re: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g },
  { id: 'aadhaar', re: /\b[2-9][0-9]{3}\s?[0-9]{4}\s?[0-9]{4}\b/g, ok: (m) => verhoeffValid(m.replace(/\s/g, '')) },
  { id: 'mobile', re: /(?<![0-9])(?:\+91[\s-]?)?[6-9][0-9]{9}(?![0-9])/g },
  { id: 'ifsc', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  { id: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { id: 'dob', re: /\b(?:19|20)[0-9]{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])\b/g },
  { id: 'pincode', re: /(?<![0-9])[1-9][0-9]{5}(?![0-9])/g },
];

/** Deterministic format/checksum detectors over arbitrary text. */
export function detect(text: string): Detection[] {
  const out: Detection[] = [];
  for (const { id, re, ok } of DETECTORS) {
    for (const m of text.matchAll(re)) if (!ok || ok(m[0])) out.push({ id, match: m[0] });
  }
  return out;
}

export interface Classification { sensitive: boolean; reason: string }

/** Schema label first, then detectors on the value; unknown fields default to sensitive. */
export function classifyField(key: string, value: string): Classification {
  const def = PROFILE_FIELDS.find((f) => f.key === key);
  if (!def) return { sensitive: true, reason: 'unknown field: sensitive by default' };
  if (def.sensitive) return { sensitive: true, reason: 'schema label: sensitive' };
  const hit = detect(value)[0];
  if (hit) return { sensitive: true, reason: `value looks like ${hit.id}` };
  return { sensitive: false, reason: 'schema label: public, no identifier pattern' };
}
