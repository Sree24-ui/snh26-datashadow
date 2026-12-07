# Public production harness, 7 Dec 2026 (`main` @ `ebd3be1`)

**Target**
- URL: `https://snh26-datashadow.vercel.app`, after PR #6 was merged and deployed.
- The served build is the merge: the page loads `assets/index-8yVj_JJo.js` and `assets/index-CTQ-Hwdi.css`, the same hashes as a local `pnpm build` of `ebd3be1`.

**Method**
- The same method as the 6 Dec public run ([`harness-variant.diff`](../transformation-2026-12-05/verification/public-production-2026-12-06/harness-variant.diff)). The committed harness requires a Vercel token in hosted mode, so it was run from a temporary copy with that check and the token header switched off.
- No credentials were sent: no OIDC token and no bypass secret. The copy was deleted after the run; `harness/egress-test.ts` is unchanged.
- Synthetic data only.

## Result: PASS

| Check | Result |
|---|---|
| Planted identity values found in browser requests | **0 / 165** (15 workflows) |
| Leaky control form | 55 / 55 leaked |
| Requests to any other host | 0 |
| Encrypted score against the plaintext score, max abs error | 8.07e-9 over 5 runs |
| Risk check refused while offline | yes |
| Guard blocked the forced identity send | yes |

**Not measured in this run**
- Server-side leaks: Vercel logs are not readable from the harness (the local run covers this).
- The eight UI fault checks, which need the local server.

**Files**
- Raw report: [`harness/evidence/2026-12-07-public-production-ebd3be1.json`](../harness/evidence/2026-12-07-public-production-ebd3be1.json)
- Console output: [`production-harness-ebd3be1.txt`](production-harness-ebd3be1.txt)
