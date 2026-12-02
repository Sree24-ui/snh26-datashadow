import SEAL from 'node-seal';
import { ENCRYPTED_PARAMS, type EncryptedRequest, type EncryptedResponse } from './contract';

type Lib = Awaited<ReturnType<typeof SEAL>>;
type PlainText = ReturnType<Lib['PlainText']>;
export const SCALE = 2 ** 40;
export const N_FEATURES = 5;

/** SEAL context shared by client and server. Parameters must match ENCRYPTED_PARAMS. */
async function init() {
  const seal: Lib = await SEAL();
  const parms = seal.EncryptionParameters(seal.SchemeType.ckks);
  parms.setPolyModulusDegree(8192);
  parms.setCoeffModulus(seal.CoeffModulus.Create(8192, Int32Array.from([60, 40, 40, 60])));
  const context = seal.Context(parms, true, seal.SecurityLevel.tc128);
  return { seal, context, encoder: seal.CKKSEncoder(context) };
}
let lib: ReturnType<typeof init> | null = null;
export const getHE = () => (lib ??= init());

/** Browser side. The secret key is created here and never leaves; only ciphertext is sent. */
export async function createSession() {
  const { seal, context, encoder } = await getHE();
  const keygen = seal.KeyGenerator(context);
  const encryptor = seal.Encryptor(context, keygen.createPublicKey());
  const decryptor = seal.Decryptor(context, keygen.secretKey());
  return {
    encrypt(x: readonly number[]): EncryptedRequest {
      return { params: ENCRYPTED_PARAMS, ct: encryptor.encrypt(encoder.encode(Float64Array.from(x), SCALE) as PlainText)!.save() };
    },
    /** Decrypts the server's per-feature products and adds them up here. */
    decrypt(r: EncryptedResponse): { contributions: number[]; score: number } {
      const ct = seal.CipherText();
      ct.load(context, r.ct);
      const slots = encoder.decode(decryptor.decrypt(ct)!) as Float64Array;
      const contributions = Array.from(slots.slice(0, N_FEATURES));
      return { contributions, score: r.bias + contributions.reduce((a, b) => a + b, 0) };
    },
  };
}

/** Server side: multiply the encrypted features by the policy weights. Needs no keys. */
export async function applyWeights(ctB64: string, weights: readonly number[]): Promise<string> {
  const { seal, context, encoder } = await getHE();
  const ct = seal.CipherText();
  ct.load(context, ctB64); // throws if this is not a ciphertext under our parameters
  const evaluator = seal.Evaluator(context);
  const out = seal.CipherText();
  evaluator.multiplyPlain(ct, encoder.encode(Float64Array.from(weights), SCALE) as PlainText, out);
  evaluator.rescaleToNext(out, out);
  return out.save();
}
