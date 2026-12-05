import SEAL from 'node-seal';
import { ENCRYPTED_PARAMS, type EncryptedRequest, type EncryptedResponse } from './contract.js';

type Lib = Awaited<ReturnType<typeof SEAL>>;
type PlainText = ReturnType<Lib['PlainText']>;
export const SCALE = 2 ** 40;
export const N_FEATURES = 5;

/** SEAL context shared by client and server. Parameters must match ENCRYPTED_PARAMS. */
async function init() {
  const seal: Lib = await SEAL();
  const parms = seal.EncryptionParameters(seal.SchemeType.ckks);
  parms.setPolyModulusDegree(8192);
  parms.setCoeffModulus(seal.CoeffModulus.Create(8192, Int32Array.from([60, 40, 60])));
  const context = seal.Context(parms, true, seal.SecurityLevel.tc128);
  return { seal, context, encoder: seal.CKKSEncoder(context), evaluator: seal.Evaluator(context) };
}
let lib: ReturnType<typeof init> | null = null;
// A failed init (e.g. WASM refused) is not cached, so the next call retries instead of failing forever.
/**
 * Server: after a refused load, check the instance still works on a known-good ciphertext (~10 ms) and start a
 * fresh WASM module only if it does not. Fuzzing showed a malformed ciphertext can corrupt SEAL's heap so that every
 * later request fails; resetting only on a failed check (or every RESET_EVERY refusals, to bound the leak) means
 * an attacker cannot force a re-init per request.
 */
let canary: Promise<string> | null = null;
let refused = 0;
const RESET_EVERY = 50; // each refused load leaks ~0.5 MB inside SEAL's heap (measured); recycling bounds it to ~25 MB
export async function healthCheckHE(): Promise<'ok' | 'reset'> {
  if (++refused >= RESET_EVERY) { lib = null; canary = null; refused = 0; return 'reset'; }
  try {
    canary ??= getHE().then(({ seal, context, encoder }) => {
      const keygen = seal.KeyGenerator(context), pk = keygen.createPublicKey(), enc = seal.Encryptor(context, pk);
      const pt = encoder.encode(Float64Array.from([1, 1, 1, 1, 1]), SCALE) as PlainText, ct = enc.encrypt(pt)!;
      try { return ct.save(); } finally { pt.delete(); ct.delete(); enc.delete(); pk.delete(); keygen.delete(); }
    });
    await applyWeights(await canary, [1, 1, 1, 1, 1]);
    return 'ok';
  } catch { lib = null; canary = null; refused = 0; return 'reset'; } // the old instance is dropped whole and garbage collected
}
export const getHE = () => (lib ??= init().catch((e: unknown) => { lib = null; throw e; }));

/** Browser side. The secret key is created here and never leaves; only ciphertext is sent. */
export async function createSession() {
  const { seal, context, encoder } = await getHE();
  const keygen = seal.KeyGenerator(context);
  const encryptor = seal.Encryptor(context, keygen.createPublicKey());
  const decryptor = seal.Decryptor(context, keygen.secretKey());
  return {
    encrypt(x: readonly number[]): EncryptedRequest {
      const pt = encoder.encode(Float64Array.from(x), SCALE) as PlainText;
      const ct = encryptor.encrypt(pt)!;
      try { return { params: ENCRYPTED_PARAMS, ct: ct.save() }; } finally { pt.delete(); ct.delete(); }
    },
    /** Decrypts the server's per-feature products and adds them up here. */
    decrypt(r: EncryptedResponse): { contributions: number[]; score: number } {
      const ct = seal.CipherText();
      const pt = seal.PlainText();
      try {
        ct.load(context, r.ct);
        decryptor.decrypt(ct, pt);
        const contributions = Array.from((encoder.decode(pt) as Float64Array).slice(0, N_FEATURES));
        return { contributions, score: r.bias + contributions.reduce((a, b) => a + b, 0) };
      } finally { ct.delete(); pt.delete(); }
    },
  };
}

/** Server side: multiply the encrypted features by the policy weights. Needs no keys. */
export async function applyWeights(ctB64: string, weights: readonly number[]): Promise<string> {
  const { seal, context, encoder, evaluator } = await getHE();
  // SEAL objects live on the WASM heap and are not garbage collected: free them or a long-lived server leaks.
  const ct = seal.CipherText();
  const out = seal.CipherText();
  const w = encoder.encode(Float64Array.from(weights), SCALE) as PlainText;
  try {
    ct.load(context, ctB64); // throws if this is not a ciphertext under our parameters
    evaluator.multiplyPlain(ct, w, out);
    evaluator.rescaleToNext(out, out);
    return out.save();
  } finally { ct.delete(); out.delete(); w.delete(); }
}
