# DataShadow: comprehensive project audit, product evaluation and readiness assessment

- **Date:** 5 Dec 2026
- **Repository:** `~/Desktop/snh26-datashadow`
- **Audited commit:** `main` = `origin/main` = `9915c37`
- **Scope:** SNH'26, problem WD-03
- **File status:** this report is untracked and has not been committed.

## How to read this report

Every factual claim carries one of four tags:

| Tag | Meaning |
|---|---|
| **[V]** | Verified. I checked it myself during this audit, by running it, reading the code or measuring it. |
| **[C]** | Claimed. A project document or earlier report says it, and I did not re-check it. |
| **[I]** | Inferred. It follows from evidence, but I did not observe it directly. |
| **[U]** | Unknown. |

**What I did not do:**
- I changed no application code, docs, configuration or Git history.
- I did not commit, push, merge or deploy, and I changed no Vercel or GitHub settings.
- I did not access production during this audit. Every production URL returns 302 to Vercel SSO, and I left that protection alone.

**Production and preview are reported separately throughout.**
- The production harness result in this report comes from an earlier run on 5 Dec, made before this audit started. You authorised it with a temporary Trusted Sources rule (development → production), and the rule was removed afterwards.
- The preview result is a separate run, made earlier the same day.

**Refero MCP was not available.** No Refero tools are exposed in this session; only a local skill of that name is installed. I did no Refero research. The design assessment in Part 7 is my own, based on screenshots and inspecting the page in a browser.

---

## Executive assessment (one page)

**1. What has been built?**
A browser-side loan pre-check, about 1,480 lines of TypeScript. It works like this:
- It labels 12 profile fields as sensitive or public.
- It computes EMI and affordability locally.
- It sends the bank's eligibility policy only five coarse bands, which can form at most 512 possible request bodies.
- It sends the exact figures to a risk model only as a CKKS ciphertext. CKKS is a homomorphic-encryption scheme; the library is Microsoft SEAL via node-seal. The browser holds the key, the server multiplies the ciphertext by its weights without a key, and the browser decrypts the result.
- One shared contract and validator gate every outbound byte, in the browser and again on the server.
- The page shows every request byte for byte.
- A Playwright harness with a deliberately leaky control page checks that no planted value leaves the browser.

**2. What did the engineering work discover?**
- A ReDoS: an 80 KB body took 10.6 s in the validator.
- No limit on request body size.
- A malformed ciphertext that disabled the encrypted path for every request in the process. Fuzzing found this.
- A prototype-key throw in the validator.
- A guard that checked a different serialisation from the bytes actually sent.
- Double-submit key mix-ups.
- Stale answers from the offline queue applied to the wrong profile.
- Exact tenure making 2.5% of profiles unique.
- Invalid CI YAML.

All of these are fixed and each has a regression test **[V, git history, tests]**. This audit found more problems, listed in Parts 4, 6 and 13.

**3. Does it fulfil its objectives?**
Mostly. The WD-03 core is implemented and verified: classification, local and remote computation, data minimisation, and results without raw data leaving the browser.
- **Automatic execution decisions** are only partly met. A rule function decides over a hand-written static table, and the value classifier does not feed it.
- **Restricted connectivity** is only partly met. The offline "estimate" is a constant, requests have no timeout, and there is no service worker.

**4. Is it secure enough?**
For a demo with synthetic data, under the stated honest-but-curious threat model: yes. I found no Critical, High or Medium vulnerability in the code **[V]**.
For real users: no. There is no rate limiting, no result integrity, request sizes vary with the bands (a traffic-analysis leak), and requests have no timeout.

**5. Is it reliable?**
On the happy path and under real offline conditions, yes **[V]**. It is not reliable under adverse conditions:
- A hung API freezes the form indefinitely.
- A malformed but well-formed 200 response renders NaN, "undefined" or an authoritative wrong rate **[V]**.

**6. Is it efficient?**
- **CPU:** yes. The encrypted path takes about 12 ms p50 on an M1 in Node **[V]**.
- **Bytes:** no. The bundle is 1.47 MB (about 98% inlined WASM), and each encrypted request uploads 314 KB, about 3,300 times the bands request **[V]**.

**7. Is the UI/UX good?**
It is clean, legible and responsive, with no horizontal scroll at any tested width **[V]**. As a product it is weak:
- The first screen is a 12-field empty form with no explanation of the idea.
- Two results contradict each other on screen: "Unlikely" next to "Risk (medium)".
- On mobile, the evidence panel, which is the whole point, sits about three screens down.

**8. Is it complete?**
It is a complete demo for its scope. Several standard deliverables are missing: LICENSE, API reference, deck, video, and a public link.

**9. Is it production-ready?**
No. See Part 5 for the blockers.

**10. Is it ready for SNH'26?**
**Not as it stands. The blocker is access, not engineering.**
- The GitHub repository is **private**.
- Every production URL **requires a Vercel login**.
- The README contains **no URL**.
- **No deck or video** exists in the repo.

A judge today cannot open the code or the app **[V]**. The submission is due 6 Dec 2026 (the time is unknown) and needs a public repo link, a PPT and a video of at most 5 minutes **[C, strategy docs]**.

**11. What are the most important issues?**
1. Judge access: private repo, SSO-protected app, no URL, no deck or video (DC-01, High).
2. Contradictory outputs on screen, and a constant presented as an "estimate" (FN-01, FN-02).
3. First-time comprehension: the product never explains itself before asking for 12 fields.
4. No request timeout and no validation of response shape (FN-03, FN-04).
5. Docs that are now stale: "main is untouched", "production not checked", "browser harness not run on production" (DC-06, DC-07).

**Bottom line:** the engineering is better than typical hackathon work, and the record is honest. The product presentation is not. The single change that makes the most difference is letting a judge open it, and that decision is yours to make.

---

## Part 1: Project identity and original objectives

**Sources:**
- WD-03 problem statement, captured 12 Oct 2026, in `~/snh26-preparation/01-problem-statement-audit.md`
- `PRODUCT.md`, `README.md`, `ENGINEERING.md`
- `~/snh26-preparation/13-datashadow-build-plan.md` and `14-final-strategy.md`

### 1.1 Identity

| Question | Answer |
|---|---|
| Problem | Web apps send raw personal data to servers to compute things that could be computed locally, or on a reduced form of the data. WD-03 asks for systems that classify sensitive data, decide where each computation runs, minimise what leaves the browser, and keep working under restricted connectivity **[V, brief]**. |
| Intended user | An Indian loan applicant using a lender's pre-check page. The secondary audience is a judge or engineer checking the claim with DevTools open (`PRODUCT.md`) **[V]**. |
| Use case | "Am I likely to be eligible, at what rate, what's my EMI, what's my risk?", answered without giving the lender a name, PAN, Aadhaar, mobile, email, IFSC, pincode, or exact income and debt in plaintext **[V]**. |
| Central innovation | Three things combined in one auditable page: a per-computation placement decision shown with a reason; a shared allow-list contract enforced on the exact bytes in the browser and again on the server; and a CKKS path so the server's model can run on exact figures it never sees. The evidence panel and the leak harness turn the privacy claim into something you can watch **[V]**. |
| Why privacy matters here | Loan data combines direct identifiers (PAN, Aadhaar) with financial attributes. Leaking either enables fraud and profiling. Hashing does not protect these identifiers: a hashed pincode was brute-forced in about 0.25 s **[V, bench]**. |
| Must stay private | 7 direct identifiers, which never leave in any form **[V]**. Exact DOB, income, debt and loan amount never leave in plaintext **[V]**. |
| Allowed to leave | 5 bands (DTI, income, age, loan, tenure over or under 20 years) in plaintext. The exact normalised figures leave only inside a CKKS ciphertext **[V]**. |
| Computed locally | EMI, affordability, ID format and checksum checks, field classification, the placement decision, decryption and the final score sum **[V]**. |
| Computed on the server | A band lookup for eligibility and rate (`/api/derived`). One plaintext multiplication by the risk weights on the ciphertext (`/api/encrypted`) **[V]**. |
| What encryption achieves | The server computes per-feature `x_i·w_i` on exact values it cannot read (IND-CPA, honest-but-curious server). It provides **no** result integrity, and the client learns the weights. It is leveled HE with one multiplication, **not** general FHE **[V]**. |
| Difference from an ordinary risk app | An ordinary app POSTs the whole form. The leaky control page does exactly that, and the harness catches it leaking 55 of 55 planted values; DataShadow leaks 0 of 165 **[V]**. |

### 1.2 Requirement-to-implementation matrix

| Original objective | Implementation | Evidence | Status | Remaining gap |
|---|---|---|---|---|
| Sensitive-data classification | `contract.ts` labels; `classify.ts` detectors (PAN, Aadhaar with Verhoeff, mobile, IFSC, pincode, email, DOB); unknown fields treated as sensitive | `tests/core.test.ts`, `tests/properties.test.ts`; probe `classifyField('tenureMonths','560001')` → sensitive | **Fully implemented and verified** (fixed 12-field schema) | The value classifier only paints the tag (`main.ts:44`). The planner uses the static label (`planner.ts:15`). The "unknown field" branch cannot be reached from the UI. |
| Classifying computations | Hand-set flags `derivable`, `serverOnlyPolicy`, `linear` | `planner.ts:35-41` | **Partially implemented** | Nothing is inferred. Flip a flag and the routing changes. |
| Automatic execution decisions | `plan()` rule function over labels, flags, `online` and `he`, with a reason shown in the UI | core and property tests; probes | **Partially implemented** | A static table plus two runtime inputs (the offline toggle or a fetch failure, and HE availability). The brief's own failure condition, "decision is a hard-coded table → not automatic" (`01-…:49`), partly applies. `main.ts` hard-codes branches for 3 of the 5 computations (AR-01). |
| Local computation | EMI, affordability, ID checks in the browser | harness 0/165; UI chips | **Fully implemented and verified** | Runs on the main thread. The planned Worker was dropped. |
| Remote computation | `/api/derived`, `/api/encrypted` | he, server-http and harness tests; production probe 8/8 | **Fully implemented and verified** | — |
| Data minimisation | `derive()` produces 5 enumerated bands; shared validator; tenure reduced to one cut | bench: 0 unique profiles, median group 294; 422 tests | **Fully implemented and verified** | Band edges are fit to synthetic data. Request length leaks about 2.9 bits (PC-01). |
| Functional results without raw transmission | Result = server band + local EMI; encrypted score decrypted in the browser | local harness PASS; preview PASS; production harness PASS (earlier run, below) | **Fully implemented and verified** | The two results contradict for about 4.6% of profiles (FN-02). |
| Restricted connectivity (challenge) | Offline toggle → planner fallback; localStorage outbox; flush on reconnect | harness offline-then-online ×5; my t3 probes | **Partially implemented** | Constant "estimate"; no timeout; no service worker, so the page cannot load offline; the risk score is never retried; duplicate flushes (FN-01/03/05/06). |
| Reconstructing server results without raw data (challenge) | CKKS round trip | he.test; harness error ≤1.6e-8; production 8/8 | **Fully implemented and verified** | Linear only, no integrity, weights recoverable (all disclosed). |

**Conclusion.** DataShadow meets the data-protection half of WD-03 convincingly. It meets the *adaptive decision* half only formally: the decisions are real code paths with reasons, but they come from a fixed table, and connectivity is binary. A sharp judge who reads `planner.ts` will see that.

---

## Part 2: What was built and what was discovered

### 2.1 History [V, `git log --all`]

| Phase | Commits | Content |
|---|---|---|
| Original build, 2 Dec | `43eaed6` | Full app: guard, CKKS score, harness, bench |
| | `74837f6` | Free SEAL objects after each request; leak test |
| | `09e2925` | `.js` import extensions so the API runs on Vercel's Node ESM |
| | `8bdd3cd` | Harness can target a hosted deployment. Tagged `baseline-2026-12-04`. |
| Hardening round, 5 Dec, branch `hardening/operational-excellence` | `4ce50a6` | Server boundary |
| | `0ef18fa` | Client |
| | `ad9277d`, `215add6`, `00d02dc` | Crypto robustness and CI |
| | `e83f163` | Bench distributions |
| | `9a0fea4` | Review fixes |
| | `b797d91` | Tenure band |
| | `4c20e94`, `7ad0f19` | Docs, demo |
| | `ad24fad` | CI YAML fix |
| | `6dfb96c` | Docs |
| Merge (PR #1) | `34ea083` | |
| Production-check docs (PR #2) | `acce853` → merge `9915c37` | |

Baseline compared with HEAD:

| | Baseline | HEAD |
|---|---|---|
| Tests | 21 | 41 |
| Encrypted p50 | 18.6 ms (n=30) | about 12.3 ms (n=200) |
| Request size | 446 KB | 314 KB |
| Dev advisories | 5 | 0 |
| CI | none | 2 gating jobs and 1 weekly job |

### 2.2 Significant findings and fixes (hardening round)

| Finding | Original behaviour | Root cause | Fix | Regression test | Status |
|---|---|---|---|---|---|
| ReDoS in the email detector | An 80 KB POST blocked the validator for 10.6 s | Quadratic regex on an unbounded string | Detectors run only on bodies ≤1 KB | 40 KB validates in <200 ms (`server-http.test`) | Fixed **[V test]** |
| No body cap | Whole body read before validation | No streaming limit | 4 KB / ~901 KB caps while reading; 413 | server-http (declared length only) | Fixed. The streaming branch is untested (AS gap). |
| Abort crashed the server | Unhandled rejection on a mid-body abort | No error path in the reader | Shared `server/http.ts` | abort test | Fixed. It also created a latent hang (AS-05). |
| Malformed ciphertext disabled HE for the whole process | 5th header mutation → every later request failed | SEAL WASM abort or heap corruption | JS SEAL-header gate; zstd inflate cap of 270 KB; canary health check with scoped reset; recycle every 50 refusals | ciphertext fuzz, health-check concurrency test | Fixed **[V]**. Still no sanitizer run. |
| Per-refusal re-init was an amplification vector | 231 s per 2,000 refusals | Re-init on every failure | Canary check | he.test | Fixed **[C, ENGINEERING]** |
| zstd bomb | n/a (found in review) | Inflate before size check | `maxOutputLength` 270 KB | bomb test; production 422 | Fixed **[V]** |
| `__proto__` key | `validateOutbound` threw | Prototype lookup | `Object.hasOwn` | property test | Fixed **[V]** |
| Guard checked a different serialisation | The validated object ≠ the bytes sent | Two `JSON.stringify` calls | Validate `JSON.parse(exact bytes)` | core tests | Fixed **[V]** |
| Double submit | Duplicate requests; a ciphertext decrypted with another run's key | No in-flight guard | Disabled button, single flight | harness UI check | Fixed **[V]** |
| Offline queue | Stale answer applied to the wrong profile; entries dropped; no flush on real reconnect | Missing profile match and `online` listener | Match on the on-screen profile; `online` flush; keep entries on 5xx | harness reconnect check; my t3 E | Fixed **[V]**. Duplicates and stale entries remain (FN-06). |
| Encrypted figures silently capped | Income capped at ₹3 L, loan at ₹50 L | Normalisation bounds | Bounded at the form limits | he tests | Fixed **[C]** |
| Overly precise data | Exact tenure in months made 2.5% of profiles unique | Policy only needed >20y | `tenureBand` | bench uniqueness 0 | Fixed **[V]** |
| Accessibility | Errors not tied to fields; switch contrast 1.88:1 | — | aria-invalid, focus, status roles, contrast 3.23:1 | harness UI checks | Fixed **[C]**. No automated a11y suite. |
| Dev dependency advisories | 2 critical, 3 moderate (vitest 3) | Old vitest | vitest 4.1.12 | `pnpm audit` clean | Fixed **[V]** |
| CI YAML invalid | Run on `7ad0f19` failed | `${{ }}` inside flow mappings | Block style (`ad24fad`) | CI green since | Fixed **[V]** |

**Hardest bugs to find.** The cross-request SEAL heap corruption only showed up under mutation fuzzing; no audit lens found it. The stale-flush race needed a delayed response arriving during a new run.

### 2.3 Removed, simplified or left out [V]

- Web Worker: dropped.
- IndexedDB outbox: replaced with localStorage.
- RTT-aware planner and `navigator.onLine`: dropped; there is a toggle and fetch-failure detection instead.
- NetLog: replaced with Playwright request capture.
- HE → derived fallback: replaced with DENY.
- Deployed-URL latency: not done.
- anime.js motion: not shipped.

### 2.4 Incident during this engineering round

While reading the Vercel project settings, I printed the protection-bypass secret into the session output. I reported this and the secret was rotated: revoked and regenerated. The old value now returns 302 or 401 **[V at the time]**. This report contains no secret, token or bypass value.

---

## Part 3: Architecture and code quality

### 3.1 Structure [V]

| Layer | Files (LOC) | Role |
|---|---|---|
| Shared contract | `src/contract.ts` (60) | Field labels, band vocabularies, request and response types, caps |
| Shared pure domain | `classify` 37, `verhoeff` 25, `compute` 59, `planner` 41, `scoring` 25, `validate` 59, `synthetic` 28 | Detectors, banding, EMI, routing, policy, validator |
| Shared crypto | `src/he.ts` (103) | SEAL init, browser session, server `applyWeights`, canary |
| Browser shell | `main.ts` 272, `egress.ts` 48, `queue.ts` 10, `index.html` 46, `style.css` 79 | DOM, orchestration, evidence panel, outbox |
| Server | `http.ts` 43, `handler.ts` 16, `encrypted.ts` 30, `dev.ts` 42 | Capped body reader, routes, dev static server |
| Vercel functions | `api/derived.ts`, `api/encrypted.ts` (5 each) | One-line adapters to `serveApi` |

**API**

| Endpoint | Request | Response | Errors |
|---|---|---|---|
| `POST /api/derived` | 5-key band object, about 95 B | `{eligibility, rateLow, rateHigh}` | 400, 405, 413, 422 (`{error: string[]}`) |
| `POST /api/encrypted` | `{params, ct}`, about 314 KB | `{ct, bias, thresholds}` | as above, plus 500 when SEAL init fails |

**Configuration and environment** [V]
- There are no runtime secrets and no Vercel environment variables. `vercel.json` sets only headers.
- Tooling environment variables: `HARNESS`, `HARNESS_URL`, `PW_CHROMIUM`, `FUZZ_*`, `VERCEL_OIDC_TOKEN` (hosted harness only).
- The Node version is unpinned (no `engines` field, no `.nvmrc`), yet the code needs Node ≥22.15 for zstd.

### 3.2 Particularly good decisions

1. **One contract and one validator, enforced at two points.** The browser and server cannot drift apart.
2. **The guard validates the exact bytes** (`egress.ts:31-32`: serialise, re-parse, validate). This defeats `toJSON` and getter tricks.
3. **The encrypted endpoint has layered defences:** size cap while reading, a plain-JS header gate before WASM, an inflate cap, and a fail-closed canary with a scoped reset. Each layer has a test.
4. **Thin serverless adapters.** Local, harness and production share one code path. The dev server reads the production headers from `vercel.json`.
5. **Type hygiene** [V]: strict mode plus `noUncheckedIndexedAccess`, zero `any`, zero `as unknown`, zero `@ts-ignore`.
6. **Comments explain *why*,** with the measured numbers behind each threshold.

### 3.3 Decisions that will cause problems

| ID | Issue | Severity |
|---|---|---|
| AR-01 | The planner is metadata, not a dispatcher. `main.ts` hard-codes a branch for each computation, and only 2 of 5 actually check the decision. | Low |
| AR-02 / FN-01 | The offline "estimate" is a constant, `{review, 11, 14}` (`main.ts:133`). | Low |
| AR-04 | The policy weights stay out of the bundle only because of tree-shaking. No test guards this. Separately, all 512 band cells can be enumerated by querying the API. | Low |
| AR-05 / 06 | Constants (feature order, bounds) are coupled by comments, not code. Endpoints are registered in 4 places. | Low |
| AR-07 | The outbox has no shape check and no dedup. | Low |
| AR-08 | `main.ts` is a 272-line imperative module with module-level mutable state and no unit tests. 20 of its lines exceed 140 characters. | Low |
| AR-09 | 1.47 MB eager bundle. `run()` awaits SEAL init even when offline. | Low |
| AR-10 / AS-05 | `serveApi` treats any exception as a client abort and never responds, so a future handler bug becomes a hanging request. | Low |
| AR-14 / FN-04 | `send<T>` casts `res.json()` with no runtime check. | Low |

**Verdict: good, about 7.5/10 for a hackathon codebase [V].** The shared core is strong. The debt sits in the browser shell, and it is about structure, not privacy or correctness under the stated threat model. A new developer can learn the pure modules in an hour. `main.ts` would need splitting before a second flow could be added.

---

## Part 4: Security, privacy and cryptography

### 4A. Privacy

**What leaves, and in what form [V]:**

| Data | Leaves? | Form |
|---|---|---|
| Name, mobile, email, PAN, Aadhaar, IFSC, pincode | **Never** | `derive()` and `features()` never read them. The forced KYC send is blocked before `fetch`. |
| DOB, income, debt, loan, tenure | Twice | (1) As one of 512 band vectors in plaintext under TLS, about 95 B. (2) As exact normalised values inside a CKKS ciphertext of about 314 KB. |
| `/api/encrypted` response | — | Ciphertext, plus `bias` and `thresholds` in plaintext |
| Secret key | Never | WASM heap only; no public or Galois keys are sent |
| Decrypted score | Never | DOM only |
| Outbox | Device only | Bands in plaintext in localStorage, kept until flushed, re-sent automatically on the next visit |
| Metadata | Always **[I]** | IP, user agent, timing, request sizes, request sequence |
| Third parties | None | Self-hosted fonts; no URLs in the bundle; CSP `connect-src 'self'`; harness external = 0 |
| Logs | — | Client logs only Error objects. Server logs route, status, sizes and ms. Raw bodies are recorded only when `HARNESS=1`; whether that variable is unset in production is **[U]**, although no Vercel environment variables are defined at all **[V]**. |

**What "sensitive values never leave the browser" means, precisely.** The repo does not use those words. The UI says the pre-check "never sees your profile". What the code actually guarantees is:
1. Seven direct identifiers never leave, by construction.
2. Five financial and quasi-identifying attributes leave as a coarse band of about 9 bits, plus exact values under IND-CPA encryption.
3. The plaintext channel is bounded by an allow-list applied to the exact bytes.

The tagline overstates this. The server does see a coarse profile, and that profile is linked to IP and time.

**Is 0 of 165 a proof?** No [V]. The harness:
- uses 5 seeds × 3 workflows × 11 values;
- matches verbatim substrings in request URLs and bodies (and in server bodies, locally only).

It would miss:
- encoded or transformed values (base64, `%40`, hashes, reformatted numbers);
- headers, WebSocket frames, and code paths it doesn't exercise;
- size and timing channels.

The leaky control (55 of 55) proves the detector is sensitive to plaintext leaks. It does not prove the app sound beyond the paths exercised. The real guarantee is the structural allow-list.

**Quasi-identifiers [V, bench + probe]:**
- Shipped bands: 0 unique profiles, median group 294.
- Synthetic tenure is always ≤84 months, so the tenure band never varies in the data and only 256 cells are occupied. The minimum cell size is 3.
- Band edges were fit to the same synthetic population, so real data will be less anonymous **[I]**.

**Metadata leak, PC-01, Low [V]:**
- The `/api/derived` body takes **11 distinct lengths (91–101 B)** because band labels differ in length. Weighted by the population, that reveals about **2.93 of 7.75 bits** to a passive TLS observer **[I on the wire]**.
- The response takes 4 lengths (52 B means "likely", 57 B means "unlikely").
- This is the only finding that leaks band content to the in-scope network observer. Padding the body to a fixed length fixes it.

### 4B. Cryptography

| Item | Finding |
|---|---|
| Scheme and parameters | CKKS, n=8192, q=60+40+60 = 160 bits, scale 2^40, `tc128`. Within the HE Standard bound of 218 bits for 128-bit security; `parametersSet()=true` **[V]**. |
| Keys | Fresh key pair per page load, on the WASM heap, never persisted or sent **[V]**. |
| Server operation | `load` → `multiplyPlain(encode(w))` → `rescaleToNext`. One plaintext multiplication; the sum is done after decryption, on the client **[V]**. |
| Precision | Error ≤1.6e-8 (harness), 1.08e-8 (bench) **[V]**. About 2^19 of headroom after rescale. |
| Claims | No "fully homomorphic" claim. ENGINEERING says "leveled HE … no result integrity" **[V]**. |
| IND-CPA-D (Li–Micciancio) | Not applicable. Decryptions are never returned to the server **[V]**. |
| Integrity, PC-04 | **None.** A malicious server can return any per-slot values without a key. I forged a response that decrypted to `[-50,…]` with score −249.7. `bias` and `thresholds` arrive in plaintext and are trusted **[V]**. Disclosed. |
| Weight recovery, PC-03 | Exact. `w_i = c_i / x_i`, max error 2.2e-8. One query with x = 1 returns the weights directly **[V]**. The `/api/derived` policy can also be enumerated in 512 queries. The encrypted path protects the *user's inputs*, not the *bank's model*. Disclosed. |
| Replay | No nonce. Replaying gains the server nothing; TLS stops network replay **[I]**. |
| Ciphertext parsing | JS gate checks magic, version, zstd flag and a declared size equal to the decoded size. Inflate cap of 270,000 B against a real 262,241 B. A 200 MB-of-zeros bomb was rejected with 422 in <1 ms **[V]**. |
| Client-side decrypt, PC-05 | Loads the server ciphertext with no validation. Garbage was caught and the instance survived in 3 tests. There is no canary on the client **[V/I]**. |
| Encrypted guard, PC-02 | Shape-only. A SEAL-shaped header wrapping zstd(plaintext JSON with PAN and Aadhaar) **passed** `validateOutbound`. The server rejected it, but only after receiving it **[V]**. This only matters for a buggy client, which the guard's threat model does include. |
| Server canary | The server generates its own key pair, only to check the heap on a known value. It never touches user data. README's "server never holds a key" is imprecise **[V]**. |

**Verdict.** The cryptography is correctly parameterised and used for what it claims. The documentation of its limits is unusually candid.

### 4C. Application and infrastructure security [V unless marked]

| Risk | Status |
|---|---|
| XSS / injection | Mitigated. No HTML sinks; output goes through `textContent` and `append`. |
| Reflected input in errors | Not exploitable. Key names come back as JSON with `nosniff`. |
| Prototype pollution | Mitigated (`Object.hasOwn`; `__proto__` is rejected as a non-contract field). |
| Malformed requests | Mitigated: 400 / 422 / 405 / 413. |
| Path traversal | Mitigated on the dev server and tested. On Vercel, the platform serves static files. |
| SSRF | Not applicable; the server makes no outbound calls. |
| CSRF / CORS | No cookies or state. A cross-origin `text/plain` POST is processed (200) but the response is unreadable (AS-11, Info). |
| Authentication | None, by design. |
| CSP | Tight except `'unsafe-eval'` and `'wasm-unsafe-eval'`, which node-seal needs **[C, tested by the project]**. The UI line "same-origin only" overstates: navigation is not covered (AS-12). |
| Headers | HSTS, nosniff, `Referrer-Policy: no-referrer`, COOP, Permissions-Policy and `frame-ancestors 'none'` are in `vercel.json`. Production presence comes from the earlier check of deployment 34ea083 **[C/V-earlier]**; I did not re-check because production is protected. |
| DoS | **Partially mitigated.** Body caps and a bomb cap exist. Each malformed ciphertext costs about 12.2 ms CPU, and transient RSS reached 607 MB, falling to 110 MB after GC. There is **no rate limiting** (AS-03). |
| Unhandled handler exceptions | Latent hang (AS-05): an injected throwing handler timed out with no response. |
| Dependencies | `pnpm audit`: no known vulnerabilities. The lockfile is frozen in CI. Actions are pinned by tag, not SHA. |
| Secrets | None tracked; `.vercel` is gitignored. |
| Error disclosure | Server: no stacks. Client: internal errors such as "Cannot pass non-string to std::string" are shown to the user (FN-07). |
| Serverless isolation | Module-global SEAL. Any client can force instance-wide resets every 50 refusals (AS-10, Info). 160 mutated ciphertexts interleaved with honest requests left every honest result correct (worst error 5e-9). |
| Deployment exposure | Every URL is behind Vercel SSO, which shrinks the attack surface to almost nothing and also locks out judges. |

### 4D. Security test quality

| Test | What it really proves | What it does not |
|---|---|---|
| Egress harness and leaky control | Verbatim absence of 11 planted values across 15 workflows; the detector is sensitive | Encoded or transformed leaks, headers, WebSocket; server side not checked in hosted mode |
| `egress-only.test.ts` | Accidental `fetch` calls outside `egress.ts` | Bypasses: aliasing, bracket access, `img.src`, `location`, `import()`. It is a lint. |
| Ciphertext fuzz | Not vacuous. Of 30 replayed cases, 8 reached SEAL `load` and 3 computed to 200 | The status split is logged, never asserted (AS-09) |
| Bomb test | Exact 422 before SEAL | Passes on any exception, including a missing function |
| Header test | The dev server copies `vercel.json` | Vercel's real behaviour; 3 of 6 headers are unasserted |
| Seeds | Fixed seed `20261205`, 300 runs, so every CI run tests the same inputs. The deep job (3 seeds × 10,000 runs) **has never run**. | — |
| Flake candidates | `<50 ms` per detect, `<200 ms` validate, `<60 MB` RSS (AS-08) | — |
| Missing negatives | Chunked oversize bodies, oversize on the encrypted route, handler exceptions, content-type, CORS, a header-valid ciphertext that fails inside SEAL | — |

### 4E. Findings with severity

| ID | Severity | Finding | Exploitability | Impact | Remediation |
|---|---|---|---|---|---|
| DC-01 | **High** (submission) | Judges cannot reach the repo or app | Certain | Disqualification or a zero on demo-based criteria | Owner decision: make the repo public, add a public demo route or deployment, put the URL in the README |
| AS-03 | Low (Medium if made public without a firewall) | No rate limiting | Trivial, unauthenticated if public | Cost or quota exhaustion; about 12 ms CPU per bad request | Vercel Firewall rate-limit rule |
| PC-01 | Low | Request and response length leak bands | Passive TLS observer | About 2.9 bits of band data | Pad to a fixed length |
| PC-02 | Low | Encrypted guard checks shape only | Needs a buggy client | Plaintext could reach the server | Accept as residual risk, or bound the inflated size client-side |
| AS-05 / AR-10 | Low | Unexpected exceptions hang the request | Latent | Hung function until max duration | Respond 500 on non-abort errors |
| FN-03 | Low | No fetch timeout | A slow network is enough | Form locked | AbortController with a timeout, then fall back offline |
| FN-04 | Low | Response shape not validated | A buggy proxy or API change | NaN, or a wrong "authoritative" rate | Validate the response against the contract |
| PC-04 | Low / Info | No result integrity | Malicious server (out of scope) | Wrong score shown | Plausibility range check; document |
| CSP eval | Low | `'unsafe-eval'` | Needs an XSS, and none was found | Wider exfiltration if XSS appears | Keep, or move SEAL into a Worker with a narrower CSP |
| Sanitizer | Low | No ASan/UBSan on SEAL | Would need a crafted heap-corrupting ciphertext | Silent wrong-but-plausible result | Emscripten rebuild with sanitizers (not practical on an 8 GB M1 for the hackathon) |
| PC-03 | Info | Weights recoverable | By design | Model privacy only | Disclosed |
| PC-06 / PC-09 | Low / Info | Bands are quasi-identifiers; outbox kept indefinitely | — | Linkage | Expire outbox entries |

No Critical, High or Medium code vulnerability **[V]**.

---

## Part 5: Production readiness and deployment

### 5.1 Deployment facts

| Item | Value | Tag |
|---|---|---|
| Production deployment | `https://snh26-datashadow-oau4us38b-sreepadkulkarnik-9357s-projects.vercel.app`, commit **9915c37**, `dpl_8KJ9372NZQ5v6kkz6F5NWTzUBNRW` | [V, Vercel metadata] |
| Production aliases | `snh26-datashadow.vercel.app`, `snh26-datashadow-sreepadkulkarnik-9357s-projects.vercel.app`, the `-git-main-…` alias | [V] |
| Preview deployment | `https://snh26-datashadow-jjulqkmno-sreepadkulkarnik-9357s-projects.vercel.app`, commit **acce853** (same tree as 9915c37), `dpl_388YnWqN4DDszuuLkUywARqAjea6` | [V] |
| Matches latest intended code | Yes. Production = `main` HEAD. | [V] |
| Public access | **No.** Every URL returns 302 to `vercel.com/sso-api` without authentication (Vercel Authentication, all deployments). | [V, this audit] |
| GitHub repository | **Private**, no licence | [V] |
| Environment variables | None defined; none needed | [V] |
| Secrets | No runtime secrets. The bypass secret was rotated after the exposure (§2.4). | [V] |
| Build reproducibility | `pnpm install --frozen-lockfile && pnpm build` succeeds in CI and locally. Node version unpinned. | [V] |
| Functions use shared logic | Yes. `api/*.ts` → `serveApi` in `server/http.ts`. Never imported by any test. | [V] |
| CI on deployed SHA | success on 9915c37 and acce853 | [V] |

### 5.2 Production results (earlier run, 5 Dec 12:17 UTC; not repeated during this audit)

Source: `harness/evidence/2026-12-05-production-oau4us38b.json`. The file is **untracked**, so it is not in Git.
- 0 of 165 planted values in browser requests.
- External requests: 0.
- Guard blocked.
- Offline risk denied.
- Encrypted error 5.1e-9 across 5 runs.
- The control page, served locally, leaked 55 of 55.
- **Server-side leaks: not measured** (Vercel logs cannot be read).
- **UI checks: not run in hosted mode.**

Earlier hosted probe on deployment `34ea083` (`bench/out/evidence/2026-12-05-production.txt`, committed):
- 8 of 8 encrypted round trips correct.
- A garbage ciphertext, an extra field, a `tenureMonths` body and a zstd bomb were all refused with 422.
- All headers present.

### 5.3 Preview results (separate run, 5 Dec 11:19 UTC)

Source: `harness/evidence/2026-12-05-preview-acce853.json` (untracked). Same results: 0 of 165 browser leaks, external 0, error 1.1e-8, guard blocked, offline denied, control 55 of 55. Server-side leaks and UI checks were not measured.

### 5.4 Local results (this audit)

`pnpm test` 41/41; `pnpm build` OK; `pnpm audit` clean; harness PASS with 0 of 165 leaks in both browser and server, UI checks 5/5, error 1.6e-8.

### 5.5 Deployment-readiness checklist

| Item | State |
|---|---|
| Builds reproducibly | ✅ (pin Node) |
| CI gates merges | ✅ (Chromium only; deep job never run) |
| Security headers | ✅ |
| Input limits / bomb cap | ✅ |
| Rate limiting | ❌ |
| Request timeouts (client) | ❌ |
| Response validation (client) | ❌ |
| Observability: logs | ⚠️ one line per request (route, status, sizes, ms) |
| Metrics, monitoring, alerting, error reporting | ❌ none |
| Cold-start / concurrency measured on Vercel | ❌ (local init 171 ms; hosted p50 of 3.4 s includes the CLI's own start-up, so it cannot be used) |
| Rollback | ✅ Vercel instant rollback exists **[I]**; never exercised |
| Public availability | ❌ SSO-protected |
| Licence, legal, privacy notice | ❌ |
| Real-data calibration of the bands | ❌ synthetic only |

**What blocks production readiness:** no rate limiting, no monitoring or alerting, no client timeouts or response validation, no result integrity, band edges fit only to synthetic data, the page cannot load offline, browser and mobile performance never measured, and no licence or privacy notice.

### 5.6 Controlled hackathon demo

- **Local demo: ready.** `pnpm build && pnpm serve` works, the DEMO.md script matches the behaviour, and there are no console errors. Two caveats: avoid showing a profile where bands and risk contradict, and don't present the offline result as a real estimate.
- **Hosted demo for judges: not ready.** The URL requires a Vercel login. Whether to make it public is an account decision for the owner. Making it public turns AS-03 (no rate limit) into a real cost risk, so add a firewall rule at the same time.

---

## Part 6: Functionality and end-to-end experience

**Method:** local build at `http://localhost:4174`, headless Chromium through Playwright, with failures injected by `page.route` and `context.setOffline`. Scripts and raw outputs: `/private/tmp/claude-501/s/947930499640/scratchpad/audit/agent-scratch/` (`t1`–`t5`). The scratchpad is temporary.

### 6.1 Main journey

| Step | Result |
|---|---|
| Open | Works. No explanation of the product above the form. |
| Understand | Weak (Part 7). |
| Enter data | Works. "Load synthetic profile" fills everything. |
| Validate | Good: specific messages, focus moves to the field. |
| Privacy processing | Works. 5 rows with placement chips and reasons. |
| Server receives bands | 96 B body. |
| Encrypted computation | 307 KB request, about 313 ms total locally. |
| Decrypt | Risk 0.49 (low), with a per-feature breakdown. |
| Understand outcome | Weakened by the eligibility vs risk contradiction. |
| Error recovery | Good for aborts and 5xx. Poor for hangs and malformed 200 responses. |

### 6.2 Functionality matrix

| # | Feature | Expected | Actual | Evidence | Status |
|---|---|---|---|---|---|
| 1 | Synthetic profile → Check | Full result, nothing sensitive sent | 5 rows; EMI ₹11,179; review 13.3–14.8%; risk 0.49 low; proof line "0 found" | t1 `synthetic` | PASS |
| 2 | Manual valid input | Same | Likely, 9.5–11% | t1 `manual` | PASS |
| 3 | All blank | Blocked | "Enter a valid date of birth…", focus moved | t1 `allEmpty` | PASS |
| 4 | Identifier fields blank or invalid | Flag or block | Run continues; row shows "invalid"; no inline error | t1 `invalidIds` | PASS (by design) / FN-10 |
| 5 | Numeric boundaries (0, negative, >1e9, tenure 5/361/6.5, DOB 18 / 100 / future) | Rejected or accepted as specified | All correct | t1 `boundary.*`, `dob*` | PASS |
| 6 | DOB near midnight IST | Correct age | Age computed from the UTC date, so wrong between 00:00 and 05:29 IST | t5 | FAIL (FN-08) |
| 7 | Extreme values | Sensible display | "101675132172% of income" | t1 `maxAll` | Degraded (FN-09) |
| 8 | Double submit | One request | 1 request | t1, t3 D | PASS |
| 9 | `/api/derived` aborted | Provisional, queued | Works, but the "estimate" is a constant | t2 | PASS / FN-01 |
| 10 | `/api/encrypted` aborted | Deferred | Shows a "not allowed" chip (looks like a policy refusal) | t2 | Degraded (FN-07) |
| 11 | 500 / 422 | Error-provisional | Correct messages | t2 | PASS |
| 12 | 200 with malformed JSON or HTML | Error | Handled | t2 | PASS |
| 13 | 200 with `{}` / `null` | Graceful | **"₹NaN … NaN%"**, "undefined–undefined%", uncaught TypeError | t2 | **FAIL** (FN-04) |
| 14 | 200 with `rateLow:"11"` | Rejected | **"Result: Likely · 557%"** shown as authoritative | t2 | **FAIL** |
| 15 | Garbage `ct` in encrypted response | Fail closed, later runs fine | Works | t2 | PASS |
| 16 | Bad `bias`/`thresholds` | Clear message | Shows internals ("H.toFixed is not a function") | t2 | Degraded |
| 17 | Simulated offline | Local result, queue | Works; constant result for every profile | t3 A | Partial |
| 18 | Reconnect flush | Confirmed result | Works; **4 requests sent (3 identical)** | t3 A | Partial (FN-06) |
| 19 | Stale flush during a new run | Ignored | Ignored | t3 E | PASS |
| 20 | Real browser offline | Same as the toggle | Works; flushed on the `online` event | t3 B | PASS |
| 21 | Risk score after reconnect | "waits", then computes | **Never retried** | t3 H | **FAIL** (FN-05) |
| 22 | Reload with a queued item | Queue survives | Flushes on load, toggle resets, result cleared | shots.json | Partial |
| 23 | Hung API (25 s) | Timeout, then provisional | **Button stuck on "Checking…"** | t3 C | **FAIL** (FN-03) |
| 24 | Refresh mid-request | No stale state | Clean | t3 F | PASS |
| 25 | "Try sending it anyway" | Blocked with reasons | "47 B blocked, never sent", 8 reasons | t3 H | PASS |
| 26 | Console on happy path | Clean | Clean | t1/t3 | PASS |

**Product inconsistencies [V]**
- **Eligibility and risk come from two unrelated models.** Over 20,000 profiles, the mapping is consistent in only 50.5% of cases, and **4.6% directly contradict** (likely/high 2.0%, unlikely/low 2.6%). The UI shows both and does not say which one decides.
- **The band policy ignores the new loan's EMI.** It shows "Likely" next to "120% of income".
- **No dead controls.** Misleading items: the constant estimate, "waits" without a retry, the DENY chip reused for runtime failures, and a proof line that re-checks the *current* form values against past requests.

---

## Part 7: UI/UX and visual design

**Evidence:**
- Screenshots in `audit-2026-12-05/screenshots/`: `{1440,1280,768,375,320}-1-initial.png` and `-2-result.png`; `1440/375-3-offline.png` and `-4-invalid.png`.
- Measurements in `/private/tmp/claude-501/s/947930499640/scratchpad/audit/shots.json`.
- **Refero MCP was unavailable. No reference research was done.**

### 7.1 Measured [V]

- No horizontal scroll at 1440, 1280, 768, 375 or 320 px.
- One undersized touch target: the skip link, 99×23 px.
- 8 distinct font sizes; h1 is 28 px; Geist and Geist Mono are self-hosted.
- Tab order is logical: skip link, offline toggle, 12 fields (the date input takes 4 stops), buttons, log.
- Layout is three columns at ≥1100 px and **one column below 1100 px**, which includes 768.
- No console errors.

### 7.2 Visual quality

- **Monochrome and typographic, with no icons.** Panels are separated by hairline borders. It is clean and consistent, but it reads as a well-made developer tool, not a privacy product with an identity. Nothing is visually distinctive.
- **Hierarchy.** The h1 and form dominate. The two things that make DataShadow different are visually secondary to a generic form: the placement chips (sensitive/public, "this browser" / "server, bands only" / "encrypted") and the "What left this browser" log.
- **Empty states.** Before the first run, the middle and right panels are nearly empty. At 1440 px about two thirds of the first screen is blank or form (`1440-1-initial.png`).
- **Density.** After a run, the middle column is dense prose in the reason strings. The per-feature risk breakdown is numbers with no visual encoding.
- **Colour.** Red and green sensitivity tags carry meaning and also have text labels, which is good. Contrast was not formally re-measured in this audit; the project reports a switch contrast of 3.23:1 **[C]**.
- **Trust signals.** The byte-for-byte log is a genuinely strong trust device, but it is presented as a raw log, not as a clear "here is everything that left" summary.

### 7.3 User experience

- **First impression and comprehension.** The page asks for 12 fields, including PAN and Aadhaar, before saying anything about why it is safe. The privacy explanation is a jargon-heavy paragraph at the bottom (CKKS, IND-CPA, honest-but-curious). A non-technical user would hesitate to type an Aadhaar number here, which defeats the product's purpose.
- **Learning curve.** It is easy once you click "Load synthetic profile". A judge who doesn't notice that button sees an intimidating form.
- **Input usability.** Good labels, autocomplete tokens, specific errors, focus management. The identifier fields serve only format checks, so a user may wonder why they are asked for at all.
- **Loading.** Only "Checking…" on the button. There is no indication of the encrypted step's 314 KB upload, which on mobile could take seconds **[I]**.
- **Result comprehension.** "Unlikely" (bands) next to "Risk 1.08 (medium)" (encrypted), with no explanation. "Provisional estimate" is the same for everyone.
- **Mobile (375/320).** The column order is form, then plan, then evidence, so the evidence log is about three screens down (`375-2-result.png`). The core story is invisible without long scrolling.
- **Tablet (768).** Single column at 768 px wastes the width (`768-2-result.png`).
- **Accessibility.**
  - Good: field-linked errors, `role=status`, a focusable log, a skip link, keyboard order.
  - Gaps: no automated a11y testing, a small skip link, and the date input's 4 tab stops.
  - Screen-reader announcement of the per-row results was not verified **[U]**.

### 7.4 Scores (out of 10)

| Dimension | Score | Reason |
|---|---|---|
| Visual design | 5 | Clean and consistent, but generic; no identity; weak hierarchy for the differentiators |
| Usability | 5.5 | Validation and focus are good; comprehension, contradictory results and mobile ordering are poor |
| Accessibility | 7 | Solid basics, verified in the harness; no automated audit |
| Responsiveness | 6.5 | No overflow anywhere; single column at 768; evidence buried on mobile |
| Consistency | 7 | One type system, uniform chips and panels |

**Verdict:** the UI looks careful but plain. It reads as a strong engineering demo, not a finished privacy-tech product. It does not yet sell the idea in the first 10 seconds, and UX carries 15% of the judging weight.

---

## Part 8: Performance

Hardware: MacBook Air M1, 8 GB, Node 26.12. Client and server run in one Node process on localhost. Fresh audit run: `/private/tmp/claude-501/s/947930499640/scratchpad/audit/bench-audit.json`, from a `git archive` copy of HEAD.

| Metric | Value | Tag |
|---|---|---|
| Encrypted total, n=200 | p50 12.34 / p90 14.28 / p95 14.81 / p99 16.83 / max 21.22 ms, sd 1.26 | [V] |
| Encrypt / server round trip / decrypt (p50) | 4.35 / 6.55 / 1.35 ms | [V] |
| SEAL init / keygen | 171 / 6.35 ms | [V] |
| Encrypted request / response | 313,897 B / 174,979 B (3,304× the bands request) | [V] |
| Bands round trip, n=1000 | p50 0.17 / p95 0.32 / p99 0.41 ms; 95 B | [V] |
| Concurrency (one trial each) | 1 / 4 / 16 in flight: 8.1 / 38.4 / 105.2 ms wall. Serial, one thread. | [V] |
| Label agreement / error | 200/200 / 1.08e-8. Near-tautological, since it only confirms CKKS precision. | [V] |
| Shipped-band utility | Table agreement 0.8461 (an oracle upper bound), 0 unique, median group 294 | [V] |
| Bundle | 1,473.89 kB JS (514.47 kB gzip) plus 9.52 kB CSS; about 98% base64 WASM; chunk-size warning | [V] |
| Memory | About 115 MB plateau; 182 MB after a 64-request burst | [V, agent probe] |
| Improvement claim | 18.6 → about 12 ms is like for like and reproduces. README quotes the pre-cap 11.9; HEAD is 12.1–13.4. | [V] |

**Not measured:** browser WASM timing, mobile CPU, real network, Vercel cold start (the hosted 3.4 s p50 includes the `vercel curl` CLI's own start-up), serverless concurrency. Estimate only: on a phone over 4G, the first encrypted result could take about **1.5–4 s** **[I]**.

**Bottlenecks:** (1) the 314 KB upload; (2) the eager 1.47 MB bundle; (3) SEAL init on the main thread; (4) serial SEAL work per instance.

**Best fixes:** lazy `import('./he.js')` with a separate `.wasm` file; a Web Worker; `encryptSymmetricSerializable`, which roughly halves the upload; consider n=4096.

**Verdict:** fast on CPU, inefficient on bytes, unmeasured where users would actually feel it. None of the suggested measurements needs more than the M1 already in use: Chromium DevTools network throttling plus a CPU slowdown of 4–6×.

---

## Part 9: Testing and CI maturity

| Item | State [V] |
|---|---|
| Unit, property and fuzz | 41 tests in 5 files: core 16, egress-only 1, he 5, properties 13, server-http 6. 2.5 s. |
| Browser harness | Playwright Chromium, 5 seeds × 3 workflows, plus the control, plus 5 UI checks. Gates CI. |
| CI jobs | `check` (build, test, audit at `--audit-level high`) and `egress` gate every push and PR. `deep` (weekly, 3 seeds × 10,000 runs, plus bench) **has never run**. A push to main can also cancel it through the concurrency group. |
| CI history | Success on 9915c37, acce853, 34ea083, 6dfb96c, ad24fad. Failure on 7ad0f19 (YAML). |
| Missing | Lint/format, coverage, a11y automation, Firefox/WebKit, tests importing the Vercel `api/*` paths, header checks against real Vercel, performance budgets, assertion on the fuzz status split |
| Flake risk | Wall-clock and RSS assertions (AS-08); none observed in 6 green runs |
| Runtime pinning | CI Node 22, local 26, Vercel unpinned; code needs ≥22.15 |

**Maturity:** good for a hackathon. Gating CI with a real positive-control leak test is uncommon at this level. The tests are credible for "no verbatim leak on localhost Chromium". They are not evidence for production behaviour or performance. A passing suite here does **not** mean secure or production-ready.

---

## Part 10: Completeness and maturity

| Area | Classification |
|---|---|
| Privacy core (contract, guard, bands) | Mature for a demo |
| Encrypted path | Mature for a demo (linear only, no integrity) |
| Planner / "automatic decisions" | Prototype (static table) |
| Offline / restricted connectivity | Prototype (constant estimate, no timeout, no SW) |
| UI shell | Functional prototype |
| Visual design / product presentation | Early |
| Tests / CI | Above average for a hackathon |
| Docs / engineering record | Strong and honest, partly stale |
| Deliverables (licence, API doc, deck, video, public URL) | **Missing** |
| Operations (rate limit, monitoring) | Absent |

**Stale or imprecise documentation [V]:**
- ENGINEERING says "main is untouched".
- README says reachability "was not checked"; it is SSO-protected.
- README says "browser harness was not run against production"; it was run on 5 Dec, with untracked evidence.
- The 2 Dec hosted run has no committed output.
- `contract.ts:58` says "~445 KB".
- "Half a day" for Aadhaar brute force: the measured range is 13–18 h.
- "Server never holds a key": it holds a canary key.
- The disclosure line omits Vercel and the pre-event experiments.

**Overall: a strong engineering prototype that is not yet a finished submission.**

---

## Part 11: Comparison against ambition

**Three strongest aspects**
1. **A privacy boundary you can verify.** One contract, byte-exact validation at both ends, the leaky control compared against the app (55/55 vs 0/165), and a live byte log.
2. **A real, correctly scoped homomorphic computation.** Correct parameters, explicit freeing of SEAL objects, fail-closed handling of malformed ciphertexts found by fuzzing, and honest "leveled HE, no integrity" wording.
3. **Engineering honesty.** Nearly every number traces to a committed raw file, and limits are stated in the UI.

**Five weakest aspects**
1. Judges cannot access it: private repo, SSO, no URL, no deck or video.
2. The product story is invisible in the UI: no first-screen explanation, the evidence panel buried on mobile, jargon in the footer.
3. Contradictory and fake-looking outputs: bands vs risk, and a constant "estimate".
4. "Automatic decisions" and "restricted connectivity" are thinner than the WD-03 wording suggests.
5. Fragile under adverse conditions: no timeout, no response validation.

**Biggest difference-maker:** public access plus a 10-second explanation. A judge must be able to open a URL, read one sentence and one diagram explaining "your PAN never leaves; the bank sees only this", click one button, and watch the right panel. Everything technical needed for that already exists.

---

## Part 12: Scorecard (not averaged)

Weights reflect the SNH'26 judging weights: Technical 25, Innovation 20, Problem 20, UX 15, Scalability 10, Presentation 10.

| # | Category | Weight | Score /10 | Basis |
|---|---|---|---|---|
| 1 | WD-03 problem fit | High (Problem 20) | 7 | Core met; decisions and connectivity are thin |
| 2 | Innovation / originality | High (Innovation 20) | 7.5 | Auditable placement, plus CKKS, plus a positive-control harness |
| 3 | Privacy design | High (Technical) | 8 | Structural allow-list; length leak; tagline overstates |
| 4 | Cryptographic correctness | High (Technical) | 8 | Correct and honestly scoped; no integrity |
| 5 | Application security | Medium (Technical) | 7 | No High or Medium vulnerabilities; no rate limit; latent hang |
| 6 | Architecture | Medium (Technical) | 7.5 | Shared core strong; shell weaker |
| 7 | Code quality | Medium (Technical) | 7.5 | Strict types; `main.ts` debt |
| 8 | Test quality | Medium (Technical) | 7 | Real control; verbatim oracle; lint-level static check |
| 9 | CI / automation | Medium | 7 | Gating; deep job never run; Chromium only |
| 10 | Happy-path functionality | High | 8 | Works end to end; no console errors |
| 11 | Robustness / error handling | Medium | 5 | Hang, NaN, wrong authoritative rate |
| 12 | Offline / restricted connectivity | Medium (challenge) | 4.5 | Constant estimate, no timeout, no SW, no risk retry |
| 13 | CPU performance | Low | 8 | About 12 ms encrypted |
| 14 | Byte / bundle efficiency, scalability | Medium (Scalability 10) | 4 | 1.47 MB bundle, 314 KB upload, serial SEAL, unmeasured on Vercel |
| 15 | Visual design | Medium (UX 15) | 5 | Clean but generic |
| 16 | UX / comprehension | High (UX 15) | 4.5 | No first-screen story; contradictions; mobile ordering |
| 17 | Accessibility | Low-Medium | 7 | Good basics, no automation |
| 18 | Documentation and honesty | Medium (Presentation) | 7.5 | Strong but partly stale; no API doc or licence |
| 19 | Judge access / submission readiness | **Critical** (Presentation 10, gates everything) | **1.5** | Private repo, SSO app, no URL, no deck or video |

**Engineering conclusion:** solid. The privacy core and the HE path are above hackathon standard and honestly documented. The remaining defects are robustness and operational gaps, not design flaws.

**Product conclusion:** unfinished. It works, but it neither explains itself nor stays coherent: two contradictory results, and a constant labelled as an estimate. UX and comprehension are its weakest scored areas.

**Hackathon-readiness conclusion:** **not ready to submit today.** Category 19 overrides the rest: judges who cannot open the work cannot score categories 1–18. Fixing access and the deliverables is required. Fixing the result contradictions and the first-screen explanation is the highest-leverage polish.

---

## Part 13: Prioritised remediation

**Blockers are marked B. Everything else is an enhancement (E).** I have not started any of these, as instructed.

| P | B/E | Item | Finding | Effort | Owner decision needed? |
|---|---|---|---|---|---|
| P0 | B | Make the code reachable by judges: public repo, or another sanctioned way | DC-01 | Minutes | **Yes**, a GitHub visibility change |
| P0 | B | Make the demo reachable without a Vercel login: either turn off Vercel Authentication for production, or provide a recorded video as the primary demo. Add a Vercel Firewall rate limit at the same time. | DC-01, AS-03 | Minutes to 1 h | **Yes**, a Vercel protection change |
| P0 | B | Produce the PPT (Drive, viewable by anyone) and a demo video of at most 5 minutes | DC-01 | Hours | — |
| P0 | B | Add a LICENSE (and keep the third-party licence texts) | DC-05 | Minutes | Yes, choose the licence |
| P0 | B | Put the live URL and the video link in the README | DC-01 | Minutes | — |
| P0 | B | Confirm the track (App vs Web) with the organisers **[U]** | strategy docs | — | Yes |
| P1 | E | Reconcile the two results in the UI: label which model decides, or derive both from one model; include the new EMI in the band policy | FN-02 | ~1–2 h | — |
| P1 | E | Replace the constant offline "estimate" with a real local estimate, or rename it honestly ("server offline, no estimate") | FN-01, DC-02 | ~1 h | — |
| P1 | E | First-screen explanation: one sentence and a small diagram of what stays and what leaves; on mobile, move the evidence panel up or add a summary | Part 7 | ~2 h | — |
| P1 | E | Fetch timeout (AbortController) that falls back to the offline path | FN-03, DC-03 | <1 h | — |
| P1 | E | Validate API responses against the contract before rendering | FN-04, AR-14 | <1 h | — |
| P1 | E | Fix stale docs (main untouched, production checked and harness run on production, Aadhaar time, server canary key, `contract.ts:58`); commit or reference the production and preview evidence JSONs | DC-06/07/08/09 | <1 h | — |
| P2 | E | Retry the risk score on reconnect; dedup the outbox; expire old entries | FN-05/06, PC-09 | ~1 h | — |
| P2 | E | Pad `/api/derived` bodies to a fixed length | PC-01 | Minutes | — |
| P2 | E | `serveApi`: return 500 on non-abort exceptions | AS-05 | Minutes | — |
| P2 | E | Separate runtime failures from the DENY chip; hide internal error text | FN-07 | <1 h | — |
| P2 | E | Compute age from the local date | FN-08 | Minutes | — |
| P2 | E | Pin Node (`engines`, ≥22.15); test that imports `api/*` | PF-09 | Minutes | — |
| P3 | E | Lazy-load SEAL with a separate `.wasm`, a Worker, symmetric seeded encryption | PF-01/02, AR-09 | Half a day | — |
| P3 | E | Make the planner drive dispatch; feed it the value classifier; split `main.ts` | AR-01/08, DC-04 | Half a day | — |
| P3 | E | Lint, coverage, axe-core check in the harness, WebKit run, assert the fuzz status split, run the deep job once | PF-07/08, AS-09 | Hours | — |
| P3 | E | API reference, accessibility statement, troubleshooting, extended disclosure (Vercel, experiments) | DC-05/11 | 1 h | — |
| P3 | E | Browser and mobile performance with DevTools throttling (fits the 8 GB M1; no new tooling) | PF-03 | 1 h | — |
| P3 | E | Sanitizer build of SEAL | PF-13 | Days | Not worth it before the deadline; too heavy for an 8 GB M1 |

---

## Appendix A: Evidence references

**Files inspected [V]:**
- `src/`: all 12 `.ts` files plus `style.css`
- `server/` (4 files), `api/` (2 files), `index.html`, `vercel.json`, `package.json`, `tsconfig.json`, `.github/workflows/ci.yml`
- `tests/` (5 files), `harness/egress-test.ts`, `harness/naive/index.html`, `bench/bench.ts`, `bench/hosted.mts`
- `README.md`, `ENGINEERING.md`, `DEMO.md`, `PRODUCT.md`
- `bench/out/evidence/*`, `harness/evidence/*`
- `~/snh26-preparation/01-problem-statement-audit.md`, `13-datashadow-build-plan.md`, `14-final-strategy.md`, `00-competition-rules.md`

**Commits:**
- Audited HEAD: `9915c37`
- Baseline tag: `baseline-2026-12-04` → `8bdd3cd`
- Branches: `hardening/operational-excellence` `6dfb96c`, `docs/production-verification` `acce853`
- Full list in §2.1

**Commands and results (this audit, local):**

| Command | Result | Evidence file |
|---|---|---|
| `pnpm test` | 41/41 pass | `test.txt` |
| `pnpm build` | OK; 1,473.89 kB JS, chunk warning | `build.txt` |
| `pnpm audit` | No known vulnerabilities | `audit.txt` |
| `PW_CHROMIUM=… pnpm harness` | PASS | `harness-local.log`, `harness-local.json` |
| `pnpm bench`, from a copy of HEAD | — | `bench-audit.json`, `bench.log` |
| Deployment, alias, CI and repo metadata | — | `deploy.txt` |
| Screenshots and measurements | — | `shots.json`, `shots.mts` |
| Findings with skeptic verdicts | — | `findings.json` |
| Lens narratives | — | `narr-*.md` |

All evidence files are under `/private/tmp/claude-501/s/947930499640/scratchpad/audit/`. **This scratchpad is temporary.** Copy it somewhere durable if you want to keep it.

**Deployments:** production `oau4us38b` = 9915c37; preview `jjulqkmno` = acce853 (see §5.1).

**Harness evidence (untracked, in the repo):**
- `harness/evidence/2026-12-05-preview-acce853.json`
- `harness/evidence/2026-12-05-production-oau4us38b.json`

**Screenshots:** `audit-2026-12-05/screenshots/` (14 PNGs).

**Finding IDs:** AR (architecture), PC (privacy/crypto), FN (functionality), PF (performance/CI), DC (docs/claims), AS (app security/tests).
- Each finding went through an independent skeptic check.
- Original Medium severities that the skeptics downgraded to Low: AR-01/02, FN-01/02/03, PF-01/02, DC-02/03/04/05.
- DC-01 was upheld as High.

## Appendix B: Audit limitations

- **Production was not accessed during this audit.** The production results come from the earlier authorised run, are older than this report, and cover browser-side checks only.
- **No server-side leak measurement on hosted deployments.** Vercel logs cannot be read.
- **One machine only** (M1, 8 GB). No browser or mobile performance, real network, cold start or serverless concurrency measurements.
- **Chromium only.** No Firefox or Safari testing.
- **No screen-reader testing.** No formal contrast measurement.
- **No sanitizer build of SEAL.** Heap corruption that the canary misses cannot be ruled out.
- **The leak harness detects only verbatim values.**
- **Refero MCP was unavailable.** The design critique is my own judgement.
- **Unverified:** whether node-seal is maintained upstream; whether `HARNESS` is unset in production (no environment variables are defined, so probably yes); whether the deck, video or track switch exist outside the repo.
- **Bias:** I wrote much of the code under review. To counter that I used independent review lenses and adversarial skeptic verification, but the judgements in Parts 7, 11 and 12 remain mine.

## Final verdict, in plain language

DataShadow does what it claims at its core. Your PAN, Aadhaar and the other identifiers never leave the browser. The bank's server sees only coarse bands, plus an encrypted copy of the exact numbers it can compute on but not read. That is proven locally, on preview and on production by a test that catches a deliberately leaky page every time. The code behind it is careful, tested and honestly documented, better than most hackathon entries.

It is not ready to submit as it stands:
- Nobody outside your Vercel account can open the app.
- Nobody outside your GitHub account can see the code.
- There is no deck or video.

The interface also undersells the idea and contradicts itself in places. It never explains itself, shows two results that can disagree, and presents a fixed number as an "estimate". It hangs on a slow network.

It is not production-ready either: there is no rate limiting, no monitoring and no result integrity, and it has been tested only on synthetic data.

Fix access and the deliverables first. That is the difference between being scored and not being scored. Then fix the two misleading results and add a first-screen explanation.
