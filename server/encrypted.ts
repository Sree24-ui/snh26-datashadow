import { zstdDecompressSync } from 'node:zlib';
import { type EncryptedResponse } from '../src/contract.js';
import { applyWeights, getHE, healthCheckHE } from '../src/he.js';
import { RISK_BIAS, RISK_THRESHOLDS, RISK_WEIGHTS } from '../src/scoring.js';
import { validateOutbound } from '../src/validate.js';
import { received } from './handler.js';

const MAX_CT_INFLATED = 270_000;

export async function handleEncrypted(raw: string): Promise<{ status: number; body: EncryptedResponse | { error: string[] } }> {
  if (process.env.HARNESS === '1') received.push(raw); // record before validation, so rejected bodies count too
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { status: 400, body: { error: ['invalid json'] } }; }
  const v = validateOutbound('/api/encrypted', parsed);
  if (!v.ok) return { status: 422, body: { error: v.errors } };
  // The header gate trusts the declared size, but zstd can inflate a 40 KB body to GBs inside SEAL's heap.
  // Inflate here first with a hard cap: a real ciphertext inflates to 262,241 bytes.
  try { zstdDecompressSync(Buffer.from((parsed as { ct: string }).ct, 'base64').subarray(16), { maxOutputLength: MAX_CT_INFLATED }); }
  catch { return { status: 422, body: { error: ['ct does not decompress to a ciphertext of the agreed size'] } }; }
  try { await getHE(); } catch { return { status: 500, body: { error: ['encryption library failed to start'] } }; }
  try {
    const ct = await applyWeights((parsed as { ct: string }).ct, RISK_WEIGHTS);
    return { status: 200, body: { ct, bias: RISK_BIAS, thresholds: RISK_THRESHOLDS } };
  } catch {
    // With the library up, the only thing that fails here is loading the client's bytes as a ciphertext.
    // Fuzzing showed such a failure can corrupt SEAL's WASM heap for every later request: verify, re-init only if broken.
    await healthCheckHE();
    return { status: 422, body: { error: ['ct is not a valid ciphertext under the agreed parameters'] } };
  }
}
