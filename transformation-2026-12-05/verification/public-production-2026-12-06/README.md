# Public production verification, 2026-12-06

Scope: the **public** production URL `https://snh26-datashadow.vercel.app` after the switch to Standard Protection and the WAF rate-limit rule (`/api/` POST, 120 per 60 s per IP). No credentials of any kind were sent: no OIDC token, no bypass secret. Synthetic data only.

- Deployment: `dpl_9KPXpA268HXXVK7gLFp4J86BGfX7` (`n95k9elez`), built from `main` @ `80ebc72` (build log: "Commit: 80ebc72").
- Earlier evidence, kept separate: [`../preview/`](../preview/README.md) (preview, token) and [`../production-2026-12-06/`](../production-2026-12-06/README.md) (production `jn93qgz03`, temporary Trusted Sources rule).

## Results

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Stable URL loads without login | **200** | [access-and-build.txt](access-and-build.txt) |
| 2 | Previews and generated deployment URLs protected | **302 → Vercel login**: `n95k9elez`, `jn93qgz03`, `pb91f8eik`, `g1mvrf3pg`, branch alias `git-fea-faeac6` | same |
| 3 | Team aliases | **Protected (302)**: `snh26-datashadow-sreepadkulkarnik-9357s-projects.vercel.app` and `snh26-datashadow-git-main-…vercel.app`. Only `snh26-datashadow.vercel.app` is public | same |
| 4 | Hosted harness, no token | **PASS** | [harness.txt](harness.txt), [raw report](../../../harness/evidence/2026-12-06-public-production-80ebc72.json) |
| 5 | Planted values in browser requests | **0 / 165** (15 workflows) | same |
| 6 | Leaky control | **55 / 55** (runs on the local dev server) | same |
| 7 | External requests | **0** | same |
| — | Encrypted vs plaintext score | max abs error **2.88e-9** over 5 runs (limit 1e-4) | same |
| 8 | Full sample-profile assessment | **Pass** at every width: "Illustrative assessment", 5/5 stages | [interaction.json](interaction.json) |
| 9 | Journey map, encryption, result, KYC refusal, offline | **Pass.** Running stage seen at every width; measured sizes (ranges 97–99 B, sealed packet 306–307 KB); KYC "Try sending it anyway" → blocked chip; app offline toggle → risk not sent (harness); network drop → "Waiting for the server", result after reconnect ([screenshot](screenshots/1440-offline.png)) | same |
| 10 | 320 / 375 / 768 / 1280 / 1440 px | **Pass.** Overflow 0, no 4xx. The only console errors are two `ERR_INTERNET_DISCONNECTED` at 1440 from the deliberate network drop | same, `screenshots/` |
| 11 | Build = `main` | **Pass.** Served `index.html` `9fd029ec…`, `index-CtY80qIQ.js` `fb845590…`, `index-DSLUjIZa.css` `90be176b…` = local `dist/` | [access-and-build.txt](access-and-build.txt) |

## Rate limit (after the tests above)

[rate-limit-burst.txt](rate-limit-burst.txt): after a 65 s pause, 125 sequential POSTs with an invalid body (`{}`) to `/api/derived` from one IP, all through edge region `bom1` (Mumbai).

- Requests 1–120: **422** (invalid body, handled by the app).
- Requests 121–125: **429**, `x-vercel-mitigated: deny`. The limit triggers exactly after 120.
- `/api/encrypted` was not burst-tested.
- After a further 65 s, a normal assessment from the same IP succeeded: `/api/derived` 200, `/api/encrypted` 200 ([final-assessment.json](final-assessment.json), screenshot kept locally).

Vercel rate-limit counters are regional. Every request in this test reached the Mumbai edge (`bom1`), so this shows one regional counter. Judges reaching other regions have their own counters.

## Not performed

- **Server-side leak measurement**: server logs are not readable on Vercel (`appLeakedServer: "not measured (hosted)"`).
- **The eight UI fault checks** (`uiChecks: {}`): local dev server only.
- No load or latency testing.

This is a functional and privacy check of the public deployment, not a complete security audit or load-test certification.

Screenshots committed: `screenshots/{1440,375}-{journey-done,result}.png` and `screenshots/1440-offline.png`. The other widths and the post-rate-limit result were checked (`interaction.json`, `final-assessment.json`) but kept out of the repository to save space.

## Method note

The committed harness requires a token in hosted mode. It was run from a temporary copy with only that requirement and the token header disabled ([harness-variant.diff](harness-variant.diff), two lines). The copy was deleted after the run, and the committed harness is unchanged.
