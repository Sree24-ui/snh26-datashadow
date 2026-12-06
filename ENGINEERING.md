# Engineering record

One file for the baseline, every change, and the evidence behind it. Numbers come from commands run on this machine (MacBook Air M1, 8 GB, Node 26.12, pnpm 10.28). Raw outputs are named next to each one. Nothing here was measured on Vercel unless it says so.

## 1. Baseline (before any change)

Commit `8bdd3cd` on `main`, tagged `baseline-2026-12-04`. The hardening work was done on branch `hardening/operational-excellence` and merged into `main` (`34ea083`). The product transformation (section 10) is on local branch `feature/product-transformation`, not merged, pushed or deployed.

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 21 / 21 pass |
| Type check + build | `pnpm build` | pass; main JS chunk 1,471 kB (513 kB gzip), almost all node-seal WASM inlined |
| Egress harness | `PW_CHROMIUM=<headless shell> pnpm harness` | PASS: 0 / 165 planted values leaked (browser and server), 0 external requests, guard blocked 5 / 5, encrypted score within 1.0e-8, risk refused offline; control leaked 55 / 55 |
| Benchmark | `pnpm bench` | encrypted total p50 18.6 ms / p95 23 ms over **30** samples; first use 276 ms. Raw: `bench/out/evidence/2026-12-04-baseline.json` |
| Dependency audit | `pnpm audit` | 5 advisories (2 critical, 3 moderate), all in the dev-only test runner (`vitest` 3.2.7 → `@vitest/mocker`, `tinypool`) |
| CI, lint | | none |

Not available in this session: **Refero MCP** (not connected, no tools exposed). No Refero design research was done; the visual direction locked earlier (`PRODUCT.md`) was kept.

## 2. WD-03 requirements → implementation → evidence

Source: official problem statement, captured 2026-10-12 (`~/snh26-preparation/01-problem-statement-audit.md`). The six "Expected Output" items:

| Requirement | Implementation | Verification |
|---|---|---|
| Sensitive-data classification | `src/contract.ts` labels; `src/classify.ts` detectors (PAN, Aadhaar + Verhoeff, mobile, IFSC, pincode, email, DOB); unknown fields sensitive | `tests/core.test.ts` detectors; `tests/properties.test.ts` Verhoeff and detector fuzz |
| Local computation | EMI, affordability, ID format checks run in the browser (`src/compute.ts`, `src/main.ts`) | harness: 0 planted values leave; UI shows "this browser" chips |
| Remote computation | `/api/derived` (policy on bands) and `/api/encrypted` (CKKS weights on ciphertext) | `tests/he.test.ts`, harness encrypted runs (score within 1e-8 of plaintext) |
| Automatic execution decisions | `src/planner.ts` decides per computation from contract labels and context, with a reason | `tests/core.test.ts` planner; property "never routes sensitive input where the policy forbids, never remote offline" |
| Data minimization | bands only, exact keys enforced by the shared validator on both ends; detectors as defence in depth | contract property tests; server 422 tests; harness |
| Functional results without raw transmission | result card from server bands + local exact EMI; encrypted score decrypted only in the browser | harness: result rendered, 0 leaks; bench: label agreement 200 / 200 |
| (challenge) restricted connectivity | planner marks server-policy work QUEUED (no local estimate is shown); the on-screen profile's bands wait in a one-slot outbox and are sent on reconnect, then the waiting encrypted check runs | harness `offline-then-online` and UI check "after reconnect the result belongs to the profile on screen" |

## 3. What changed, and why (in commit order)

Each item lists the problem, the fix, and the test that now guards it. "Audit" means the multi-agent audit run on 2026-12-04 (6 lenses, 3 independent skeptics per finding; 22 confirmed, 7 refuted, 16 left unverified when the run hit a usage limit and checked by hand while fixing).

**Server boundary** (`4ce50a6`)
- Quadratic regex (ReDoS): any unauthenticated POST reached the email detector with an unbounded string; 80 KB took 10.6 s. Detectors now run only on bodies ≤ 1 KB (a real body is ~100 B). Test: a 40 KB string validates in < 200 ms (the baseline takes about 2.5 s, so it fails rather than hangs).
- No body limit: bodies were read whole before validation. Now capped while reading (4 KB bands, ~901 KB ciphertext), 413 beyond. Test.
- A client aborting mid-body crashed the dev / harness server (unhandled rejection). Fixed in one shared handler `server/http.ts`, used by the dev server and both Vercel functions. Test.
- Non-POST returned 404 text locally but 405 on Vercel; now 405 everywhere. Static serving uses a resolved-path check. Tests.
- Harness now records server bodies before validation, so rejected bodies count toward the server-side leak metric.

**Client** (`0ef18fa`)
- Guard validated the object but sent a separately serialised string; it now validates `JSON.parse` of the exact bytes sent.
- A failed `fetch` was not shown in the evidence panel although the body may have arrived; now recorded as "sent, no response".
- Any server error left the page half-rendered; double submit sent duplicate requests and could decrypt one run's ciphertext with another run's key; the offline queue could apply a stale answer to a different profile, drop entries, and never flushed on a real reconnect; a ten-year-old was scored as "18-30"; "tomorrow" passed the DOB check west of UTC.
- Accessibility: errors tied to fields and focused, classification exposed to screen readers, KYC result in `role=status`, focusable log, autocomplete tokens, switch contrast (1.88:1 → 3.23:1), no horizontal scroll at 1024 px.
- Tests: 5 browser checks in the harness. Run against the baseline client, 4 of 5 fail (double submit, server error, invalid input, under-age); the reconnect check passes on both.

**Crypto** (`ad9277d`, `215add6`, `00d02dc`)
- **Found by fuzzing, not by the audit:** a malformed ciphertext could abort SEAL or corrupt its WASM heap, after which **every** request in that process failed, valid ones included (first breakage at the 5th header mutation in one run). Fixes: a plain-JS gate checks SEAL's 16-byte header (magic, version 4.1, zstd, declared size = real size) before any byte reaches WASM; after a refused load the server checks the instance on a server-owned canary (it must decrypt to the expected product within 1e-6) and starts a fresh instance only if that fails, or every 50 refusals to bound a measured ~0.5 MB leak per refusal. Result over 3 seeds × 2,000 requests (1,800 mutated, 200 valid): 0 valid-request failures, retained memory after GC flat at 230–280 MB.
- Two automated security reviews on these commits were addressed: per-refusal re-init was an amplification vector (replaced by the canary check; 231 s → 26 s per 2,000 requests), and "does not throw" was not proof of health (the canary now verifies a decrypted value).
- CKKS modulus 60/40/40/60 → 60/40/60: the second 40-bit level was never used. Same-method benchmark: total p50 18.2 → 11.9 ms, request 446 → 314 KB, response 314 → 175 KB, cold start 273 → 172 ms, error unchanged. Total modulus 160 bits, below SEAL's 218-bit limit for 128-bit security at n = 8192.
- The "exact figures" sent encrypted were silently capped (income at ₹3 lakh a month, loan at ₹50 lakh), so the encrypted score ignored real values above that. Now bounded only at the form's own limit.
- Fuzzing also found `validateOutbound('__proto__', …)` threw (prototype lookup). Fixed with an own-key check.
- `vitest` 3 → 4.1.12 clears all 5 advisories (`pnpm audit`: no known vulnerabilities).
- CSP experiment: removing `'unsafe-eval'` breaks node-seal in Chromium (harness timed out), so it stays, now with evidence.

**Headers, CI** (`00d02dc`): `frame-ancestors 'none'`, HSTS, Permissions-Policy, COOP added; the dev server reads the same headers from `vercel.json`, so local runs and the harness test what ships. CI in `.github/workflows/ci.yml` (section 7).

**Benchmark** (`e83f163`): see section 6.

**Review fixes** (`9a0fea4`). A second multi-agent review of the diff (10 findings confirmed, 6 refuted) found:
- **zstd decompression bomb (P2).** The header gate trusts the declared size, which is the compressed size. A 20 KB body with a valid header inflated to gigabytes inside SEAL's heap (4.8 GB RSS, 2 s blocked) and the canary still passed. The server now inflates the ciphertext itself with a 270 KB cap (a real one inflates to 262,241 bytes) before SEAL reads it. Test: the bomb passes the shared header gate and is refused by the cap; with the cap lifted, the test fails. Cost: about 0.5 ms per encrypted request (section 6).
- The dev server sent the production CSP on the harness control page, blocking its inline script, so `pnpm harness` and the CI egress job would fail. Headers now apply to app routes and static files only.
- Under a burst, a health check could drop a fresh SEAL instance another request had just started. A check now resets only the instance it tested. Test: 120 concurrent checks (crossing the 50-refusal recycle twice) while 30 honest requests run: all 30 return the right score.
- Client: the offline queue dropped entries on a 5xx (now kept and retried; dropped only on 4xx or a guard refusal); the result after a server error claimed a request was queued (it was not); a flush answer for the previous profile could paint into a new run.
- Tests that would not have caught a regression: ciphertext mutations now also hit the zstd frame; the harness reconnect check gets a different answer per queued body, so applying the wrong one shows on screen; UI checks are skipped on hosted runs (they need the local build).

**Data minimisation** (`b797d91`). The bands request carried tenure in exact months, but the server's policy only asks whether it is over 240 months. It now sends `tenureBand: '<=20y' | '>20y'`. On the 60,000 synthetic profiles: profiles unique on their request 2.48% → 0% (median group 294), table agreement 82.8% → 84.6%. Evidence: `bench/out/evidence/2026-12-05-tenure-band-run{1,2,3}.json`.

## 4. Security assessment

Threat model (unchanged, also shown in the app): an honest-but-curious server and its logs, a network observer of request bodies, and a buggy client code path trying to send a field outside the contract. Out of scope: a compromised browser or extension, WebRTC / DNS side channels, traffic analysis, a malicious server returning wrong results, re-identification from bands combined with outside data, model privacy (the client learns each weight's contribution).

| Area | What was done | Result |
|---|---|---|
| Authentication / authorisation | None exists: the service is stateless, holds no user data and no per-user resources. Nothing to escalate to. | n/a, by design |
| Input validation | Shared validator on client and server; exact keys, enumerated bands (tenure included), size bounds, SEAL header gate; server-side capped zstd inflate before SEAL | unit, property and fuzz tests (section 5) |
| Injection | No database, no shell, no templating; DOM is built with `textContent` / `append` only (no `innerHTML` of data) | code review |
| SSRF / open redirect / path traversal | Server makes no outbound requests and no redirects; static path containment tested | test |
| Prototype pollution | `__proto__` keys rejected by the allow-list; endpoint lookup is own-key only (bug found and fixed) | property tests |
| DoS | ReDoS removed; body caps; zstd bomb refused before SEAL; malformed-ciphertext heap corruption contained. Rate limit: Vercel Firewall, 120 POST `/api/` per 60 s per IP (section 8). | tests, availability runs, burst test 6 Dec |
| Secrets | No secrets in code or bundle; the server holds no key that decrypts user data; the canary key only decrypts the server's own test value; harness reads `VERCEL_OIDC_TOKEN` from the environment and attaches it to the hosted origin only | grep over tracked files |
| Logging | Vercel functions log route, status, sizes, duration as one JSON line. No request content. | code review |
| Headers | CSP (`connect-src 'self'`, `frame-ancestors 'none'`, no inline script), HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP | test on dev server; Vercel applies `vercel.json` |
| Dependencies | `pnpm audit`: none after the vitest upgrade. Only `esbuild` has an install script (binary download). | audit |
| Cryptography | CKKS (Microsoft SEAL 4.1 via node-seal 5.1.7), n = 8192, 60/40/60, scale 2^40, 128-bit (SEAL's `tc128`). The server multiplies a ciphertext by plaintext weights and rescales; it never holds a user key. This is **leveled HE with one plaintext multiplication**, not general fully homomorphic computation, and gives **no result integrity**. CKKS decryption results are never sent back to the server, so IND-CPA^D key-recovery attacks do not apply in this protocol. | `tests/he.test.ts`, property test: error < 1e-6 over the whole accepted input range |

## 5. Testing

| Suite | Command | Count | Notes |
|---|---|---|---|
| Unit | `pnpm test` | 16 | detectors, bands, contract, planner, scoring |
| Result rule, response parsing, deadlines, audit regressions | `pnpm test` | 29 | audit contradiction cases, 20,000-profile invariant, every part combination, boundaries, 13 malformed answers, timeout/5xx/offline (section 10) |
| Encrypted path | `pnpm test` | 5 | round trip, garbage rejected, ciphertext uniqueness, WASM heap leak regression, health check under a burst |
| Server boundary | `pnpm test` | 6 | ReDoS bound, 413, 405, abort, traversal, headers |
| Single egress point | `pnpm test` | 1 | static check that only `src/egress.ts` calls a network API |
| Property / fuzz | `pnpm test` (default depth) | 13 | seeded; `FUZZ_SEED`, `FUZZ_RUNS`; planner property now also asserts server policy is never shown as a local result |
| Deep fuzz | `FUZZ_SEED=n FUZZ_RUNS=10000 pnpm exec vitest run tests/properties.test.ts` | 13 × 3 seeds | all pass, ~20 s per seed (1,000 ciphertext mutations each) |
| Browser end to end | `pnpm harness` | 20 workflows + 8 UI checks | leaks counted in browser requests and server bodies; UI checks include malformed answers, a hung server, and the request preview matching the sent body |

Coverage percentages were not measured (no coverage tool installed).

**Sanitizers.** The project compiles no native code. node-seal ships a prebuilt SEAL WASM binary; AddressSanitizer / UBSan would need SEAL rebuilt with Emscripten and `-fsanitize`, which was not done. What was done instead: mutation fuzzing of the ciphertext parser through the real server path (which found the heap-corruption bug), a WASM-heap leak regression test, and availability runs with memory tracking. No sanitizer coverage is claimed.

## 6. Benchmarks

`pnpm bench`. Node, localhost: compute and serialisation only, no WAN. All post-warm-up samples kept, no outlier trimming. Raw files in `bench/out/evidence/`.

| | Baseline (old params, old method) | Old params, new method | 60/40/60 (3 runs, before review fixes) | Final: + inflate cap, tenure band (3 runs) |
|---|---|---|---|---|
| Encrypted samples | 30 after 3 warm-ups | 200 after 20 | 200 after 20, ×3 | 200 after 20, ×3 |
| Total p50 | 18.6 ms | 18.19 ms | 11.52–11.91 ms | 12.08–13.39 ms |
| Total p95 | 23 ms | 20.41 ms | 13.23–15.20 ms | 14.95–19.63 ms |
| Total p99 | (not reported) | 25.06 ms | 14.0–22.5 ms | 17.1–26.7 ms |
| Request / response | 445,908 / 313,867 B | 445,636 / 313,847 B | 313,893 / 174,979 B | 313,825 / 174,979 B |
| Cold start | 276 ms (init + keys together) | 273 ms init | 170–172 ms init + ~6 ms keys | 170–176 ms init + ~6 ms keys |
| Bands round trip p50 / p99 | 0.2 ms / n.a. (n = 300) | | 0.16–0.17 / 0.42–0.43 ms (n = 1,000) | 0.16–0.17 / 0.45–0.50 ms |
| Decrypted label = plaintext label | asserted, not measured | | 200 / 200 every run | 200 / 200 every run |
| 16 encrypted requests in flight | not measured | | 94–105 ms wall (single-threaded SEAL: they queue) | 111–128 ms wall |

The final runs are about 0.5–1.5 ms slower at p50: the server now inflates each ciphertext under a cap before SEAL (one extra zstd pass over 262 KB), and run-to-run noise on this laptop is of the same order. Bands requests are 95 B (tenure band instead of months).

Methodology changes: full distributions (min, p50, p90, p95, p99 when n ≥ 100, max, mean, sd); cold start split into WASM init and key generation; a concurrency probe; the "exact values 100%" row is no longer a literal (label agreement is measured on the encrypted path).

## 7. CI / quality gates

`.github/workflows/ci.yml`. Its first run on GitHub (5 Dec) failed before any job started: two `${{ }}` expressions sat inside inline `{ }` YAML mappings, which is invalid YAML. The earlier note here said "syntax-checked locally"; it had not been parsed. Fixed in block style; the next run (47509683420, on `ad24fad`) passed `check` in 20 s and `egress` in 1 min. Jobs:
- `check`, every push and PR: frozen-lockfile install, strict `tsc` + build, all tests, `pnpm audit --audit-level high`.
- `egress`, every push and PR: Playwright Chromium, build, harness. Fails unless 0 leaks, the control leaks everything, and all UI checks pass. Uploads the report.
- `deep`, weekly or manual: 3 seeds × 10,000 fuzz cases, plus the benchmark (artefacts uploaded).
- No deploy step in CI. Vercel's Git integration deploys every push to `main` to production and every other branch to a preview, so merging to `main` is the deploy decision.
- Secret scanning: not in CI. GitHub push protection is an account setting and was not changed.

## 8. Remaining risks (honest list)

- **Rate limiting is per IP and per region only.** A Vercel Firewall rule allows 120 POSTs to `/api/` per 60 s per IP (Hobby: one fixed-window rule). On 6 Dec, 125 invalid POSTs to `/api/derived` from one IP got 422 ×120 then 429 ×5, all at the Mumbai edge (`bom1`); normal requests recovered after the window. Counters are regional, so traffic spread across IPs or regions is not capped, and `/api/encrypted` was not burst-tested. Without the rule, a burst of malformed ciphertexts costs about 15 ms of CPU each and pushed peak RSS to about 850 MB in a tight local loop. There is no in-app rate limit.
- **Silent heap corruption by an accepted ciphertext** would not trigger the canary check, which runs after refusals only. Fuzzing observed corruption only on refused loads.
- **Production is public and verified browser-side only.** Production is `80ebc72` at **https://snh26-datashadow.vercel.app**, public since 6 Dec under Standard Protection; previews, deployment-specific URLs and both team aliases still return 302 to the Vercel login. Against the public URL with no credentials: build hashes match `main`, harness 0/165 in browser requests, control 55/55, 0 external requests, encrypted score error ≤ 2.88e-9, five widths and the offline, network-drop and KYC-refusal states pass (`harness/evidence/2026-12-06-public-production-80ebc72.json`, `transformation-2026-12-05/verification/public-production-2026-12-06/`; the harness ran from a two-line local variant without its token requirement, see `harness-variant.diff`). Server-side leaks, the eight UI fault checks, and load or latency were not tested hosted. Earlier the same day: production `28f05ab` (deployment `jn93qgz03`). On 6 Dec its served HTML, JS and CSS matched the local build byte for byte, and the hosted browser harness passed against it: 0/165 in browser requests, control 55/55, 0 external requests, encrypted score error 7.4e-9 (`harness/evidence/2026-12-06-production-jn93qgz03.json`, `transformation-2026-12-05/verification/production-2026-12-06/`). Server-side leaks are not measurable on Vercel and the eight UI fault checks run locally only. Access used a temporary Trusted Sources rule (development → production), reset to default afterwards and re-checked (development token → production is refused again).
- **Bands are fit to synthetic data.** (The tenure band is not fitted: it is the policy's own 240-month cut.) Utility and uniqueness numbers will differ on real applicants.
- The encrypted path offers **no result integrity**, and the client learns the server's weights.
- `'unsafe-eval'` remains in the CSP (required by node-seal, tested).
- Coverage % not measured; sanitizers not run (section 5).
- The SEAL chunk is still 1.46 MB (507 kB gzip, inlined WASM), but since section 10 it loads after first paint; the page’s own JS is 29.9 kB (11.8 kB gzip), and an idle-time preload still fetches SEAL about 0.2 s after opening. SEAL still runs on the main thread (no Worker).

## 9. Production readiness (evidence-based)

| Item | State |
|---|---|
| Builds reproducibly from the lockfile | yes (`pnpm install --frozen-lockfile && pnpm build`) |
| Tests, fuzz, e2e green locally | yes (section 5) |
| CI | green on GitHub: `check` and `egress` pass on `ad24fad` (run 47509683420); `deep` runs weekly or on demand, not yet triggered |
| Security headers | yes |
| Input limits, DoS hardening | yes, except rate limiting |
| Structured logging without personal data | yes (Vercel functions) |
| Health check endpoint | no. The service is stateless; Vercel's own function health applies. Add `/api/health` if an external monitor is set up. |
| Error tracking / alerting | no |
| Deployed and checked | production = `80ebc72`, public at `snh26-datashadow.vercel.app` (6 Dec, browser side, rate limit tested at `bom1`). Before that `28f05ab` (section 10): hosted browser harness and five-width check on 6 Dec (`harness/evidence/2026-12-06-production-jn93qgz03.json`; browser side only, UI fault checks local only). Earlier: API probe on `34ea083` and browser harness on `9915c37` (5 Dec). Behind Vercel login |
| Rollback | Vercel keeps immutable deployments; rollback is a promote of the previous one (not exercised) |
| Data retention | server stores nothing; the browser keeps at most one bands-only request in `localStorage` until it is sent, and clears it on page load |

**Assessment:** a well-tested prototype with a verified privacy property and hardened inputs. **Not production-ready.** It lacks rate limiting, monitoring and alerting, public access, result integrity, and real-data calibration of the bands.

## 10. Product transformation (branch `feature/product-transformation`, local only)

Driven by the 5 Dec audit (`audit-2026-12-05/`). Correctness first, then the interface. Full write-up: `transformation-2026-12-05/DATASHADOW-PRODUCT-TRANSFORMATION-REPORT.md`.

**One result rule** (`src/decision.ts`). The page used to show the band policy's eligibility and the encrypted risk label side by side; they come from different models and contradicted each other for about 4.6% of synthetic profiles, and the policy ignores the new loan's EMI (a profile could read "Likely" next to repayments of 120% of income). Now three parts feed one outcome and the most cautious decides:

| Part | Where | likely | review | unlikely |
|---|---|---|---|---|
| Bank policy | server, on bands | table says likely | review | unlikely |
| Risk score | server on ciphertext, decrypted here | score < 0.5 | < 1.2 | ≥ 1.2 |
| Affordability (FOIR) | here, exact figures | (EMI + repayments)/income ≤ 40% | ≤ 55% | > 55% |

Edges belong to the milder class. If the policy or risk part is missing, there is no outcome: each part shows its own state (queued, waiting, failed). The FOIR limits are illustrative, like the rest of the policy. Tests: the two audit cases, a 20,000-profile invariant (outcome never milder than any part), every part combination, boundaries.

**Answers are checked before use** (`parseDerivedResponse`, `parseEncryptedResponse` in `src/validate.ts`, applied inside `send()`): exact keys, enum values, finite rates in 0.1–36%, ordered, ciphertext shape and SEAL header, finite bias, two increasing thresholds. The decrypted contributions must be finite and below 1e5 in size (honest ones are below 3e4). A rejected answer is logged as "answer rejected" and shown as "Result unavailable" with a retry button. This removes "₹NaN", "undefined–undefined%" and "Likely · 557%".

**Every request has a deadline** (`AbortSignal.timeout`: 8 s for bands, 20 s for the ciphertext), covering the body read too. A timeout is reported as "did not answer within N seconds"; it is not queued, because the body may have arrived.

**Offline is truthful.** The constant "provisional estimate" (`{review, 11–14%}` for every profile) is gone. Offline, the planner marks the policy QUEUED and the risk check waits; the page says "No result yet" and estimates nothing. The outbox holds one entry (the profile on screen), so reconnecting sends one request, not every stale and duplicate profile; after it answers, the waiting encrypted check runs (before, it never retried). The outbox is cleared on page load, because an answer for a profile no longer on screen has nowhere to go.

**Smaller fixes.** Age is computed on the local calendar date (UTC was a day behind in IST before 05:30). Runtime failures have their own "failed" state, no longer the planner's "not allowed" chip, and internal error text goes to the console, not the page. Blank identity fields read "not given", not "invalid". A failed key-pair creation is no longer cached.

**Interface.** Rebuilt on the supplied design tokens (`src/theme.css`, the only place colours, type, spacing and radii are defined; Tailwind is not installed, so they are CSS custom properties rather than an `@theme` block). Hero with a "what leaves this browser" summary before any input; grouped form (identity documents collapsed and optional); an ink "Before you send" panel beside the submit button with a live preview of the exact bands body (the harness asserts it equals the body sent) and the request inspector; result card with the outcome, next step and the three parts; "where each part ran"; an ink "how it works" section; plain-language limits. Fonts: Davinci and Helvetica Now are not in the repo and were not added (licensing), so the stacks fall back to Georgia and Helvetica Neue/Arial; the Geist packages were removed.

**Journey map** (`src/journey.ts`, direction in `PRODUCT.md`). The fixed "what leaves this browser" byte figures were replaced by a live transit map in two planes (this browser / bank server, split by the privacy boundary): green ends inside the browser, blue carries the five ranges to the bank policy, purple carries the sealed ciphertext to blind compute and back. Every station state is derived from the run (`policy`, `risk`, a display-only `riskStep`) and sizes come only from requests the egress log recorded as sent; a packet animates once per real request and waits at the server while the request is in flight. Offline closes gates at the boundary; `prefers-reduced-motion` gets static states. The page now re-renders as each request settles rather than when both have, so the slower check no longer hides an answer that has already arrived. Flow colours are tokens in `theme.css` (light values ≥4.95:1 on putty, dark variants ≥9.2:1 on ink). Render-blocking JS after this change: 42.3 kB (15.9 kB gzip).

**Performance.** SEAL is loaded with `import()` after first paint: render-blocking JS went from 1,474 kB (514 kB gzip) to 29.9 kB (11.8 kB gzip). The SEAL chunk (1,456 kB, 507 kB gzip) is not render-blocking, but an idle-time preload fetches it within about 0.2 s of opening, so a full visit still downloads about 1.5 MB of JS. Measured in Chromium on localhost: first check 70–98 ms with the preload, 276–296 ms without it, 25–30 ms after that (`transformation-2026-12-05/verification/perf-first-use.json`). Encrypted path unchanged: total p50 13.2 ms in a fresh run (`bench/out/evidence/2026-12-05-transformation.json`), inside the earlier 12.1–13.4 ms range.
