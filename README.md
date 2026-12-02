# DataShadow Web (SNH'26, WD-03)

A loan pre-check that never sees your profile. The browser classifies fields, decides where each computation runs, and the server receives only coarse bands declared in a data contract. Every byte that leaves is shown on screen and checked by an automated test.

## Run
```bash
pnpm install
pnpm test            # 21 unit tests, including "only src/egress.ts may touch the network"
pnpm build && pnpm serve   # http://localhost:4173
pnpm bench           # utility vs granularity, latency and bytes, hash recoverability -> bench/out/report.json
PW_CHROMIUM=<path to an installed chromium> pnpm harness   # egress test with a leaky control; omit PW_CHROMIUM if Playwright's own browser is installed
```

## How it works
- `src/contract.ts`: which fields are sensitive and the only shapes allowed to leave. Client guard and server both import it.
- `src/classify.ts`: schema labels plus deterministic detectors (PAN, Aadhaar with Verhoeff checksum, mobile, IFSC, pincode, email, DOB). Unknown fields are sensitive.
- `src/planner.ts`: per computation, decides LOCAL, REMOTE_DERIVED, REMOTE_ENCRYPTED or DENY, with a reason shown in the UI.
- `src/he.ts`, `server/encrypted.ts`: CKKS (node-seal). The browser makes the keys, encrypts normalised features, and decrypts the result. The server multiplies the ciphertext by policy weights and never holds a key.
- `src/egress.ts`: the only code that calls `fetch`. Validates against the contract first; offline requests queue (bands only) and flush on reconnect.
- `server/handler.ts`: re-validates with the same rules and scores bands against a server-held policy table.
- `harness/egress-test.ts`: plants synthetic identifiers, runs 4 workflows x 5 profiles in headless Chromium, and counts planted values seen in requests and in server logs. A deliberately leaky control page must leak all of them, or the test fails.

## Latest harness result (local, Chromium only)
App: 0 of 165 planted values left the browser or reached the server, 0 external requests, guard blocked the forced attempt 5 of 5. Encrypted risk score matched the plaintext reference within 7.7e-9 in 5 of 5 runs, and is refused while offline. Control: 55 of 55 leaked. Raw output: `harness/out/report.json`.

**Hosted run** (Vercel preview deployment, same Chromium): 0 of 165 planted values appeared in any browser request, 0 external requests, guard blocked 5 of 5, encrypted score within 6.1e-9 of plaintext in 5 of 5, risk refused offline; the local leaky control still leaked 55 of 55. Server logs are not readable on Vercel, so the server-side leak count is not checked in this run (the local run covers it). Run it with `vercel env run -- sh -c 'HARNESS_URL=<preview-url> npx tsx harness/egress-test.ts'`; output goes to `harness/out/report-hosted.json`.

## Benchmarks (local, `pnpm bench`, synthetic data, 60,000 profiles)
Numbers below are one run on one laptop; latency varies by a few ms per run, the utility table is deterministic. Raw output: `bench/out/report.json`.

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

The bands the app sends (4 bands each, tenure exact) recover 83% of the exact label with 2.5% of profiles unique (lookup-table method). Before retuning the edges to this population they recovered 77% with 0.9% unique; the cost is more uniqueness, mostly from sending tenure exactly. The edges are equal-frequency on the synthetic population, rounded, with open-ended first and last bands. They are fit to synthetic data, so refit on real applicant data before trusting these percentages. Between 8 and 16 bins, agreement gains 5 points while uniqueness jumps from 4% to 75%: that is the case for the encrypted path when exact values matter.

**Cost of the encrypted path** (node, localhost, so compute and serialisation only; add your network round trip, and browser WASM will differ):

| | Bands (`/api/derived`) | Encrypted (`/api/encrypted`) |
|---|---|---|
| Request / response | 97 B / 53 B | 445,592 B / 313,971 B (337 KB / 237 KB gzipped) |
| p50 / p95 total | 0.2 / 0.4 ms | 18 / 22 ms (encrypt 6.6, server 8.8 round trip, decrypt 2.9) |
| First use | none | about 260 ms to load SEAL and generate keys |

Reference: the raw synthetic profile is 273 B, so the encrypted request is about 1,600 times larger.

**Why not just hash the identifiers?** Unsalted SHA-256 measured at about 1.8 million hashes per second on one thread. A hashed pincode was recovered in 0.24 s and a hashed date of birth in 0.02 s (both searched for real). Extrapolating from that rate, not measured: worst case about 0.6 hours for an Indian mobile number, 12 hours for an Aadhaar number, 460 hours for a PAN, on one CPU thread. A GPU is far faster and was not measured.

## Limits
- Hosted check done once on Vercel (`npx tsx bench/hosted.mts <url>`): 8 of 8 encrypted round trips decrypted to the plaintext score, a garbage ciphertext and an extra field were both rejected with 422. The 4 s median it printed includes starting the `vercel curl` process and uploading 445 KB, so it is an upper bound, not a browser latency.
- Relative imports carry `.js` extensions because Vercel runs the API functions as Node ES modules.
- Encrypted path costs roughly 400x the bytes of the bands request, and the client learns per-feature contributions, so the server's weights are not private.
- The CSP includes `unsafe-eval` and `wasm-unsafe-eval` because node-seal needs them; `connect-src 'self'` still limits network access to the same origin.
- Linear functions only, no result integrity. See the in-app limits section for the full threat model.

## Disclosure
Built with Claude Code (AI-assisted). Third party: node-seal 5.1.7 / Microsoft SEAL (MIT), Vite, TypeScript, Vitest, tsx, Playwright (test only), Geist and Geist Mono fonts (SIL OFL, self-hosted). All data is synthetic.
