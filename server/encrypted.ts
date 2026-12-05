import { type EncryptedResponse } from '../src/contract.js';
import { applyWeights } from '../src/he.js';
import { RISK_BIAS, RISK_THRESHOLDS, RISK_WEIGHTS } from '../src/scoring.js';
import { validateOutbound } from '../src/validate.js';
import { received } from './handler.js';

export async function handleEncrypted(raw: string): Promise<{ status: number; body: EncryptedResponse | { error: string[] } }> {
  if (process.env.HARNESS === '1') received.push(raw); // record before validation, so rejected bodies count too
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { status: 400, body: { error: ['invalid json'] } }; }
  const v = validateOutbound('/api/encrypted', parsed);
  if (!v.ok) return { status: 422, body: { error: v.errors } };
  try {
    const ct = await applyWeights((parsed as { ct: string }).ct, RISK_WEIGHTS);
    return { status: 200, body: { ct, bias: RISK_BIAS, thresholds: RISK_THRESHOLDS } };
  } catch {
    return { status: 422, body: { error: ['ct is not a valid ciphertext under the agreed parameters'] } };
  }
}
