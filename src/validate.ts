import { BANDS, ENCRYPTED_PARAMS, ENDPOINTS, MAX_CT_B64, MAX_DERIVED_BYTES, type DerivedResponse, type EncryptedResponse } from './contract.js';
import { detect } from './classify.js';

export interface Verdict { ok: boolean; errors: string[] }

/** Shared by the browser egress guard and the server: the same rules on both ends. */
export function validateOutbound(endpoint: string, payload: unknown): Verdict {
  if (endpoint === '/api/encrypted') return validateEncrypted(payload);
  const errors: string[] = [];
  const allowed = Object.hasOwn(ENDPOINTS, endpoint) ? (ENDPOINTS as Record<string, readonly string[]>)[endpoint] : undefined; // own keys only: "__proto__" is not an endpoint
  if (!allowed) return { ok: false, errors: [`endpoint ${endpoint} is not in the contract`] };
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { ok: false, errors: ['payload must be a plain object'] };
  }
  const obj = payload as Record<string, unknown>;
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) errors.push(`field "${k}" is not in the contract`);
  for (const k of allowed) if (!(k in obj)) errors.push(`field "${k}" is missing`);
  for (const [k, bands] of Object.entries(BANDS)) {
    if (k in obj && !(bands as readonly unknown[]).includes(obj[k])) errors.push(`"${k}" is not an allowed band value`);
  }
  // Defence in depth: even a contract-shaped body must not contain an identifier pattern.
  // A valid body is ~100 bytes; the size bound keeps the detectors (one is quadratic on long letter runs) cheap.
  const text = JSON.stringify(payload);
  if (text.length > MAX_DERIVED_BYTES) errors.push(`body is larger than any contract shape (${MAX_DERIVED_BYTES} bytes)`);
  else for (const hit of detect(text)) errors.push(`body contains a ${hit.id} pattern`);
  return { ok: errors.length === 0, errors };
}

/**
 * Ciphertext is opaque, so the shape is what we can check: exact keys, fixed parameter set, base64 only,
 * bounded size. The identifier detectors are NOT run on ct: random base64 would trip them by chance
 * (a 500 KB string contains many 6-digit runs). The server additionally refuses anything that does not
 * deserialise as a ciphertext under these parameters.
 */
function validateEncrypted(payload: unknown): Verdict {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { ok: false, errors: ['payload must be a plain object'] };
  const o = payload as Record<string, unknown>;
  const errors: string[] = [];
  for (const k of Object.keys(o)) if (k !== 'params' && k !== 'ct') errors.push(`field "${k}" is not in the contract`);
  if (o.params !== ENCRYPTED_PARAMS) errors.push('"params" is not the agreed parameter set');
  if (typeof o.ct !== 'string' || o.ct.length < 1000 || o.ct.length > MAX_CT_B64 || o.ct.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(o.ct)) {
    errors.push('"ct" must be base64 ciphertext of a bounded size');
  } else if (!sealHeaderOk(o.ct)) errors.push('"ct" does not carry the expected SEAL header');
  return { ok: errors.length === 0, errors };
}

/**
 * SEAL's 16-byte serialisation header, checked in plain JS before any byte reaches the WASM parser:
 * magic 0xA15E, header size 16, SEAL 4.1, zstd, reserved 0, and a declared size equal to the real decoded size.
 * Fuzzing showed malformed headers can abort SEAL and leave its WASM heap unusable, so this is a hard gate.
 */
function sealHeaderOk(ct: string): boolean {
  const h = atob(ct.slice(0, 24));
  const u8 = (i: number) => h.charCodeAt(i);
  const u32 = (i: number) => (u8(i) | (u8(i + 1) << 8) | (u8(i + 2) << 16) | (u8(i + 3) << 24)) >>> 0;
  const decoded = (ct.length / 4) * 3 - (ct.endsWith('==') ? 2 : ct.endsWith('=') ? 1 : 0);
  return u8(0) === 0x5e && u8(1) === 0xa1 && u8(2) === 16 && u8(3) === 4 && u8(4) === 1 && u8(5) === 2
    && u8(6) === 0 && u8(7) === 0 && u32(8) === decoded && u32(12) === 0;
}

// ---- inbound: the browser never renders a server answer it has not checked ----
// A 200 with the wrong shape once painted "₹NaN" and "Likely · 557%" (a string rate concatenated). Now the
// answer must match the contract exactly before any of it reaches the page.
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: string[] };
const plainObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const exactKeys = (o: Record<string, unknown>, keys: readonly string[], errors: string[]) => {
  for (const k of Object.keys(o)) if (!keys.includes(k)) errors.push(`unexpected field "${k}"`);
  for (const k of keys) if (!Object.hasOwn(o, k)) errors.push(`field "${k}" is missing`);
};
const finiteIn = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const MAX_RATE_PCT = 36; // the policy table tops out at 21.5% p.a.; anything far above is not a rate this service quotes

export function parseDerivedResponse(x: unknown): Parsed<DerivedResponse> {
  if (!plainObject(x)) return { ok: false, errors: ['answer is not an object'] };
  const errors: string[] = [];
  exactKeys(x, ['eligibility', 'rateLow', 'rateHigh'], errors);
  if (!(['likely', 'review', 'unlikely'] as unknown[]).includes(x.eligibility)) errors.push('"eligibility" is not likely, review or unlikely');
  if (!finiteIn(x.rateLow, 0.1, MAX_RATE_PCT)) errors.push(`"rateLow" is not a rate between 0.1% and ${MAX_RATE_PCT}%`);
  if (!finiteIn(x.rateHigh, 0.1, MAX_RATE_PCT)) errors.push(`"rateHigh" is not a rate between 0.1% and ${MAX_RATE_PCT}%`);
  else if (finiteIn(x.rateLow, 0.1, MAX_RATE_PCT) && x.rateLow > x.rateHigh) errors.push('"rateLow" is above "rateHigh"');
  return errors.length ? { ok: false, errors } : { ok: true, value: x as DerivedResponse };
}

export function parseEncryptedResponse(x: unknown): Parsed<EncryptedResponse> {
  if (!plainObject(x)) return { ok: false, errors: ['answer is not an object'] };
  const errors: string[] = [];
  exactKeys(x, ['ct', 'bias', 'thresholds'], errors);
  if (typeof x.ct !== 'string' || x.ct.length < 1000 || x.ct.length > MAX_CT_B64 || x.ct.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(x.ct) || !sealHeaderOk(x.ct)) {
    errors.push('"ct" is not a ciphertext under the agreed parameters');
  }
  if (!finiteIn(x.bias, -100, 100)) errors.push('"bias" is not a finite number');
  const t = x.thresholds;
  if (!Array.isArray(t) || t.length !== 2 || !finiteIn(t[0], -100, 100) || !finiteIn(t[1], -100, 100) || !(t[0] < t[1])) errors.push('"thresholds" are not two increasing numbers');
  return errors.length ? { ok: false, errors } : { ok: true, value: x as EncryptedResponse };
}
