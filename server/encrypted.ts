import { type EncryptedResponse } from '../src/contract';
import { applyWeights } from '../src/he';
import { RISK_BIAS, RISK_THRESHOLDS, RISK_WEIGHTS } from '../src/scoring';
import { validateOutbound } from '../src/validate';
import { received } from './handler';

export async function handleEncrypted(raw: string): Promise<{ status: number; body: EncryptedResponse | { error: string[] } }> {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { status: 400, body: { error: ['invalid json'] } }; }
  const v = validateOutbound('/api/encrypted', parsed);
  if (!v.ok) return { status: 422, body: { error: v.errors } };
  try {
    const ct = await applyWeights((parsed as { ct: string }).ct, RISK_WEIGHTS);
    if (process.env.HARNESS === '1') received.push(raw);
    return { status: 200, body: { ct, bias: RISK_BIAS, thresholds: RISK_THRESHOLDS } };
  } catch {
    return { status: 422, body: { error: ['ct is not a valid ciphertext under the agreed parameters'] } };
  }
}
