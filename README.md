# DataShadow: a loan pre-check where your identity never leaves the browser (SNH'26, WD-03)

![First screen: the consignment note](transformation-2026-12-07/screenshots/after-1440-first.png)

Loan pre-checks usually ask for your PAN, Aadhaar, income and debts, and send all of it to a server in readable form. DataShadow runs the same check, but the browser decides what may leave. Identity stays in the page. The bank's policy receives five broad ranges, about 100 bytes. The exact figures go out once, sealed with a CKKS key made in the page: the server computes the risk score on the ciphertext without being able to read it, and only the browser can decrypt the answer. Every request is shown on screen, and an automated harness checks that none of them carries a planted identity value.

**Live:** https://snh26-datashadow.vercel.app. Production serves this design (`main` @ `ebd3be1`), verified by the public harness run on 7 Dec below.

## For judges: three minutes

1. **Open the page and press *See it run*.** It fills in a synthetic profile and runs the real workflow: the same form, the same egress guard and the same two requests. The result appears in well under a second once the encryption library has loaded.
2. **Scroll to *Route of every check*.** The route map and the scan board show what crossed the boundary: green stays in the browser, blue goes as ranges, purple goes sealed.
3. **In *Where each part ran*, press *Try sending it anyway* on the KYC row.** The egress guard refuses the identity lookup before anything is sent, a *Refused at origin* stamp lands on the row, and the declared contents at the top change to `0 · 1 refused`.
4. **Back at the top, read *What leaves, compared*.** An illustrative conventional form would send 12 readable fields. DataShadow lists the two requests it actually sent, with sizes taken from its request log, and counts the sensitive values found in any readable request (0).
5. **Switch on *Simulate offline* and run it again.** Nothing is estimated: the ranges wait in a one-slot queue, and the result reads *Waiting for the server* until you reconnect.
6. **Open *Engineering evidence*.** It links the raw harness reports, the tests and the limits.

| After a run | Route | Compared |
|---|---|---|
| ![Result](transformation-2026-12-07/screenshots/after-1440-after-run.png) | ![Tracking](transformation-2026-12-07/screenshots/after-1440-tracking.png) | ![Compared](transformation-2026-12-07/screenshots/after-compare.png) |

## Architecture

![The sealed packet and its specification](transformation-2026-12-07/screenshots/after-packet-1440.png)


```mermaid
flowchart LR
  subgraph B["Browser (trusted)"]
    F[Form] --> C["classify.ts<br/>labels + detectors"]
    C --> P["planner.ts<br/>LOCAL / DERIVED / ENCRYPTED / DENY"]
    P -->|identity, exact EMI| L["compute.ts<br/>local checks"]
    P -->|5 ranges| E["egress.ts<br/>only fetch, contract-checked"]
    P -->|5 exact figures| H["he.ts<br/>CKKS keygen + encrypt"]
    H --> E
    P -.->|KYC lookup| X["refused before sending"]
    D["decision.ts<br/>most cautious check wins"]
    L --> D
  end
  subgraph S["Server (untrusted with identity)"]
    R["/api/derived<br/>policy on ranges"]
    Q["/api/encrypted<br/>weights × ciphertext, no key"]
  end
  E -->|"≈ 97 B ranges"| R
  E -->|"≈ 307 KB ciphertext"| Q
  R -->|band verdict| D
  Q -->|sealed score| H2["he.ts decrypt"] --> D
```

## WD-03 requirement → implementation → evidence

Condensed from `ENGINEERING.md` section 2.

| Requirement | Implementation | Evidence |
|---|---|---|
| Sensitive-data classification | `src/contract.ts` labels; `src/classify.ts` detectors (PAN, Aadhaar with Verhoeff, mobile, IFSC, pincode, email, DOB); unknown fields are sensitive | `tests/core.test.ts`, `tests/properties.test.ts` (fuzz) |
| Local computation | EMI, affordability and ID format checks in the browser (`src/compute.ts`) | Harness: 0 of 165 planted values leave |
| Remote computation | `/api/derived` (policy on ranges), `/api/encrypted` (CKKS weights on ciphertext) | `tests/he.test.ts`; harness: encrypted score within 1e-8 of plaintext |
| Automatic execution decisions | `src/planner.ts` decides per computation, with a reason shown in the UI | Planner tests and property "never routes sensitive input where the policy forbids, never remote offline" |
| Data minimisation | Ranges only; exact keys enforced by one shared validator on both ends | Contract property tests; server 422 tests; harness |
| Functional results without raw transmission | Result from server ranges + local EMI + score decrypted only in the browser | Harness: result rendered, 0 leaks; bench: 200 / 200 labels match |
| Restricted connectivity | Server work marked QUEUED, one-slot outbox, sent once on reconnect | Harness `offline-then-online` and UI check |

## Verification

- Public production harness (7 Dec, `ebd3be1`, no credentials): 0 of 165 planted values in browser requests, leaky control 55 of 55, 0 external requests, encrypted score within 8.07e-9. Raw: [`harness/evidence/2026-12-07-public-production-ebd3be1.json`](harness/evidence/2026-12-07-public-production-ebd3be1.json); method and scope: [`transformation-2026-12-07/PRODUCTION-HARNESS.md`](transformation-2026-12-07/PRODUCTION-HARNESS.md). Previous design, 6 Dec: [`2026-12-06-public-production-80ebc72.json`](harness/evidence/2026-12-06-public-production-80ebc72.json).
- Same build, local (7 Dec): 0 / 165 in browser and server, control 55 / 55, 70 / 70 tests, fuzz 10,000 runs, UI fault checks 8 / 8. Raw: [`harness/evidence/2026-12-07-local-final-transformation.json`](harness/evidence/2026-12-07-local-final-transformation.json). Details and the privacy-code hash comparison: [`transformation-2026-12-07/VERIFICATION.md`](transformation-2026-12-07/VERIFICATION.md).
- Final page screenshots at 1440 px and 375 px, after a demo run and a KYC refusal: [`transformation-2026-12-07/screenshots/final/`](transformation-2026-12-07/screenshots/final/).
- Spatial route (Three.js, lazy, with the SVG map as fallback; add `?flat` to the URL to skip it): screenshots, recording, bundle and performance measurements in [`threejs-2026-12-07/REPORT.md`](threejs-2026-12-07/REPORT.md).
- Design and technology evaluation (CSS/SVG vs Anime.js vs Three.js vs Blender): [`transformation-2026-12-07/REPORT.md`](transformation-2026-12-07/REPORT.md).

## What the encryption protects, and what it does not

| Property | Status | Why |
|---|---|---|
| Input confidentiality | Protected | The server sees only CKKS ciphertext and never holds the key. |
| Model secrecy | Not protected | The browser learns per-feature contributions, so the weights can be inferred. They are policy, not a secret. |
| Output leakage | Partly | The score is decrypted only in the browser, but the server's range verdict and request timing are visible to it. |
| Integrity | Not protected | Nothing proves the server applied the right weights; a malicious server could return a wrong score. |

Encryption is still worth having because the thing that must stay private is the applicant's exact income and debt, not the bank's weights. Ranges alone recover about 85% of the exact risk label; the sealed packet gives the exact answer without the server ever seeing the exact figures.

## Honest limits

- This is a deterministic, illustrative rule-based assessment, not a validated lending model or a lender's decision. Thresholds are prototype values.
- Linear scoring only, and no result integrity (see the table above).
- The sealed request is about 3,300 times the size of the ranges request.
- The CSP needs `unsafe-eval` and `wasm-unsafe-eval` for node-seal; `connect-src 'self'` still holds.
- The hosted harness does not measure server-side leaks or the eight UI fault checks; the local run covers both.
- No screen-reader or real-device testing.

---

## Engineering detail

A loan pre-check that keeps your identity in the browser. The browser classifies fields, decides where each computation runs, and the server receives only coarse bands declared in a data contract, plus an encrypted copy of five figures it can compute on but not read. Every byte that leaves is shown on screen and checked by an automated test.

The result combines three checks and the most cautious one decides: the bank policy on the bands (server), the encrypted risk score (decrypted in the browser), and affordability, repayments including the new EMI as a share of income (browser; up to 40% likely, up to 55% review, both illustrative prototype values). This is a deterministic rule-based assessment, not a validated lending model or a lender’s decision. If a check is missing, no outcome is shown. Offline, nothing is estimated: the bands request waits in a one-entry queue and is sent on reconnect. Business rules: `ENGINEERING.md` section 10.

## Run
```bash
pnpm install
pnpm test            # 70 tests: unit, server boundary, seeded property/fuzz (FUZZ_SEED / FUZZ_RUNS for deep runs)
pnpm build && pnpm serve   # http://localhost:4173 (same security headers as production, read from vercel.json)
pnpm bench           # utility vs granularity, latency distributions and bytes, hash recoverability -> bench/out/report.json
PW_CHROMIUM=<path to an installed chromium> pnpm harness   # egress test with a leaky control + UI regression checks; omit PW_CHROMIUM if Playwright's own browser is installed
```

## How it works
- `src/contract.ts`: which fields are sensitive and the only shapes allowed to leave. Client guard and server both import it.
- `src/classify.ts`: schema labels plus deterministic detectors (PAN, Aadhaar with Verhoeff checksum, mobile, IFSC, pincode, email, DOB). Unknown fields are sensitive.
- `src/planner.ts`: per computation, decides LOCAL, REMOTE_DERIVED, REMOTE_ENCRYPTED or DENY, with a reason shown in the UI.
- `src/he.ts`, `server/encrypted.ts`: CKKS (node-seal). The browser makes the keys, encrypts normalised features, and decrypts the result. The server multiplies the ciphertext by policy weights and never holds a key.
- `src/egress.ts`: the only code that calls `fetch`. Validates against the contract first, gives every request a deadline, and returns an answer only after it passes a strict shape check (`src/validate.ts`).
- `src/decision.ts`: the one rule that turns the three checks into a result.
- `server/handler.ts`: re-validates with the same rules and scores bands against a server-held policy table.
- `src/spatial.ts`, `src/scene3d.ts`: the optional 3D view of the route. Presentation only: they read the journey snapshot (run states and measured sizes) and never send a request or see a form value.
- `harness/egress-test.ts`: plants synthetic identifiers, runs 3 app workflows plus a leaky control x 5 profiles in headless Chromium, and counts planted values seen in requests and in server logs. A deliberately leaky control page must leak all of them, or the test fails.

## Latest harness result (local, Chromium only)
App: 0 of 165 planted values left the browser or reached the server, 0 external requests, guard blocked the forced attempt 5 of 5. Encrypted risk score matched the plaintext reference within 2.5e-9 in 5 of 5 runs, and is refused while offline. Control: 55 of 55 leaked. UI regression checks (double submit, server error, malformed answers from both endpoints, hung server, request preview equals sent body, invalid input, ten-year-old date of birth, offline then reconnect): 8 of 8. Latest run: 7 Dec on the final-transformation build (local only), encrypted score within 2.5e-9; output: `harness/evidence/2026-12-07-local-final-transformation.json` (each run writes `harness/out/report.json`). Previous: 5 Dec, `harness/evidence/2026-12-05-local-transformation.json`, within 7.3e-9.

**Hosted browser run** (Vercel preview deployment, same Chromium, 2 Dec, an older version; the production run on 5 Dec is under Limits, and neither covers the product-transformation build): 0 of 165 planted values appeared in any browser request, 0 external requests, guard blocked 5 of 5, encrypted score within 6.1e-9 of plaintext in 5 of 5, risk refused offline; the local leaky control still leaked 55 of 55. Server logs are not readable on Vercel, so the server-side leak count is not checked in this run (the local run covers it). Run it with `vercel env run -- sh -c 'HARNESS_URL=<preview-url> npx tsx harness/egress-test.ts'`; output goes to `harness/out/report-hosted.json`.

## Benchmarks (local, `pnpm bench`, synthetic data, 60,000 profiles)
Numbers below are from one laptop; latency varies by a few ms per run, the utility table is deterministic. Raw output: `bench/out/report.json`; the runs quoted here are kept in `bench/out/evidence/2026-12-05-tenure-band-run{1,2,3}.json`.

**What the server can still decide from bands.** Ground truth is the exact linear risk label (low/medium/high, 35/47/18 percent of the synthetic population). Agreement is measured on a held-out half. Always guessing the biggest class scores 47 percent.

| Bins per feature (equal-frequency) | Server applies its model to bin means | Profiles unique on their bin tuple |
|---|---|---|
| 1 | 47% | 0% |
| 2 | 61% | 0% |
| 4 | 82% | 0.06% |
| 8 | 90% | 3.9% |
| 16 | 95% | 75% |
| 32 | 98% | 98% |
| exact values (encrypted path) | 100% | n/a, server sees only ciphertext |

The bands the app sends (4 bands each, plus tenure as over or under 20 years) recover 85% of the exact label (84.6%, lookup-table method) with no profile unique on its request; the median profile shares its request with 294 others. Until 5 Dec the app sent tenure in exact months, which made 2.5% of profiles unique and recovered 82.8%: the server's policy only ever asked whether tenure is over 20 years, so the exact value added risk and no utility. The edges are equal-frequency on the synthetic population, rounded, with open-ended first and last bands. They are fit to synthetic data, so refit on real applicant data before trusting these percentages. Between 8 and 16 bins, agreement gains 5 points while uniqueness jumps from 4% to 75%: that is the case for the encrypted path when exact values matter.

**Cost of the encrypted path** (node, localhost, so compute and serialisation only; add your network round trip, and browser WASM will differ). Three runs, n = 1,000 bands and n = 200 encrypted samples each after 20 warm-ups, no samples dropped; raw files in `bench/out/evidence/`.

| | Bands (`/api/derived`) | Encrypted (`/api/encrypted`) |
|---|---|---|
| Request / response | 95 B / 57 B | 313,825 B / 174,979 B (237 KB / 132 KB gzipped) |
| Total p50 / p95 / p99 | 0.16–0.17 / 0.34–0.36 / 0.45–0.50 ms | 12.1–13.4 / 15.0–19.6 / 17.1–26.7 ms across the three runs (encrypt 4.3, server round trip 6.4–7.4, decrypt 1.4 at p50) |
| First use | none | about 170 ms to start SEAL, then 6 ms for keys |
| 16 requests at once | | about 110–130 ms wall: one Node process does SEAL work on one thread, so requests queue |

The server round trip is about 0.5 ms slower than before the review fixes because the server now inflates each ciphertext under a size cap before SEAL reads it (see `ENGINEERING.md`, section 4). The encrypted request is about 3,300 times the bands request, and the raw synthetic profile is 273 B. The decrypted label matched the plaintext label in 200 of 200 samples per run (measured, not assumed).

Earlier versions used the CKKS modulus chain 60/40/40/60. One multiply by plaintext plus one rescale needs only one 40-bit level, so it is now 60/40/60. Measured with the same benchmark: total p50 18.2 → 11.9 ms, request 446 → 314 KB, response 314 → 175 KB, first use 273 → 172 ms, score error unchanged (about 1e-8). Files: `2026-12-05-old-params-new-method.json` vs `bench-final-run1.json`.

**Why not just hash the identifiers?** Unsalted SHA-256 measured at 1.2 to 1.7 million hashes per second on one thread. A hashed pincode was recovered in about 0.25 s and a hashed date of birth in about 0.02 s (both searched for real). Extrapolating from that rate, not measured: worst case under an hour for an Indian mobile number, about half a day for an Aadhaar number, and 500–700 hours for a PAN, on one CPU thread (the rate varied from 1.2 to 1.7 million per second across runs). A GPU is far faster and was not measured.

## Limits
- Production check on 5 Dec, on the deployment of merge commit `34ea083` (`npx tsx bench/hosted.mts <url>`, requests through `vercel curl`): 8 of 8 encrypted round trips decrypted to the plaintext score; a garbage ciphertext, an extra field, the old `tenureMonths` body and a zstd bomb were all refused with 422; the bands body with `tenureBand` got 200; all security headers present. Output: `bench/out/evidence/2026-12-05-production.txt`. Later that day the browser harness passed against production `9915c37` (0 of 165 in browser requests; `harness/evidence/2026-12-05-production-oau4us38b.json`). On 6 Dec the product-transformation build (`main` @ `80ebc72`) went public at **https://snh26-datashadow.vercel.app** (Standard Protection: previews, deployment-specific URLs and team aliases still require a Vercel login). Against the public URL, with no credentials, the browser harness passed: 0 of 165 in browser requests, leaky control 55 of 55, 0 external requests, encrypted score error at most 2.88e-9 (`harness/evidence/2026-12-06-public-production-80ebc72.json`, `transformation-2026-12-05/verification/public-production-2026-12-06/`). Server-side leaks and the eight UI fault checks were not measured hosted; no load testing.
- Relative imports carry `.js` extensions because Vercel runs the API functions as Node ES modules.
- Encrypted path costs about 3,300x the bytes of the bands request, and the client learns per-feature contributions, so the server's weights are not private.
- The CSP includes `unsafe-eval` and `wasm-unsafe-eval` because node-seal needs them (tested: without `unsafe-eval` the encrypted path never completes in Chromium); `connect-src 'self'` still limits network access to the same origin.
- Rate limiting is a platform rule only: a Vercel Firewall rule allows 120 POSTs to `/api/` per 60 s per IP (429 beyond). Tested once on 6 Dec at the Mumbai edge (requests 121–125 got 429, normal requests recovered after the window); Vercel counts per region, so a client spread across regions or IPs gets more. Without it, a burst of malformed ciphertexts costs the server about 15 ms each and raised peak memory to about 850 MB in a tight local loop.
- Linear functions only, no result integrity. See the in-app limits section for the full threat model.

## Disclosure
Built with Claude Code (AI-assisted). Third party: node-seal 5.1.7 / Microsoft SEAL (MIT), Vite, TypeScript, Vitest, tsx, Playwright (test only). Fonts: Archivo and Courier Prime (SIL Open Font License), self-hosted through `@fontsource`, so the page makes no third-party requests. All data is synthetic.
