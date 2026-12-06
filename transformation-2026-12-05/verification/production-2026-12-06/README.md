# Production deployment verification, 2026-12-06

Scope: the **production** deployment. The earlier preview check of the same build is separate: [`../preview/`](../preview/README.md).

- Deployment: `snh26-datashadow-jn93qgz03-…vercel.app` (`dpl_DtWZpc9a5jfQ3556ycSd4UoAQnNa`), target production, aliases `snh26-datashadow.vercel.app` and two team aliases.
- Commit: `28f05ab` (merge of PR #3; same tree as `c9b8c07`). The Vercel status on `28f05ab` links this deployment.
- Access: Vercel Authentication stayed on. Reached with the short-lived development OIDC header through a temporary Trusted Sources rule on the project's self-access entry (defaults kept, development → production added), applied by the owner for this run and reset to default straight afterwards. No bypass secret used or created; no token recorded here.
- Data: synthetic only.

## Protection before and after

| Check | Before the rule | After reset to default (2026-12-06 13:39 UTC) |
|---|---|---|
| Unauthenticated request to production | 302 → `vercel.com/sso-api` (Vercel login) | 302 → `vercel.com/sso-api` (also on `snh26-datashadow.vercel.app`) |
| Development token → production | 403 `TRUSTED_SOURCES_ENVIRONMENT_MISMATCH` | 403 `TRUSTED_SOURCES_ENVIRONMENT_MISMATCH` |
| Development token → preview `pb91f8eik` | 200 | 200 |

The temporary development → production permission was removed successfully: protection behaves exactly as it did before the run. The rule list itself was set and reset by the owner in the dashboard; these checks are the externally observable evidence.

## Results

| # | Check | Result |
|---|---|---|
| C1 | Served build = committed build | **Pass.** HTML `9fd029ec…`, `index-CtY80qIQ.js` `fb845590…`, `index-DSLUjIZa.css` `90be176b…`: identical to local `dist/` ([build-match.txt](build-match.txt)) |
| C2 | Hosted privacy harness | **PASS** ([harness.txt](harness.txt), [raw report](../../../harness/evidence/2026-12-06-production-jn93qgz03.json)) |
| C3 | Planted identity values in browser requests | **0 / 165** (15 workflows) |
| C4 | Leaky control | **55 / 55** leaked (control page runs locally; it does not exist on production) |
| C5 | Encrypted vs plaintext score | max abs error **7.37e-9** over 5 runs (harness limit 1e-4) |
| C6 | External requests | **0** |
| C7 | 320 / 375 / 768 / 1280 / 1440 px | **Pass.** 5/5 stages done, "Illustrative assessment", measured sizes (ranges 96–99 B, sealed packet 306–307 KB), overflow 0, no 4xx, no console errors before the deliberate network-drop step ([interaction.json](interaction.json)) |
| C8 | States | **Pass.** Processing: a running stage was observed at every width. Completed: as C7. Offline (app toggle, harness): risk request denied, "Waiting for the server" → result. Network drop (browser offline, 1440): "Waiting for the server", lines queued at closed gates ([screenshot](screenshots/1440-offline.png)), result after reconnect. Refused: KYC "Try sending it anyway" → blocked chip; harness `guardBlocked` true |

The two console errors recorded under 1440 are `ERR_INTERNET_DISCONNECTED` for `/api/derived` and `/api/encrypted`, caused by the deliberate network-drop step.

## Not performed in hosted mode

- **Server-side leak measurement**: server logs are not readable on Vercel (`appLeakedServer: "not measured (hosted)"`).
- **The eight UI fault checks** (`uiChecks: {}`): they inject faults into the local dev server and ran locally only.
- No load, latency or rate-limit testing.

Screenshots committed: `screenshots/{1440,375}-{journey-done,result}.png` and `screenshots/1440-offline.png`. The other widths were checked (results in `interaction.json`) but kept out of the repository to save space.
