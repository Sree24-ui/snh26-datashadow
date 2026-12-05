# Demo script (about 4 minutes)

Setup: `pnpm install && pnpm build && pnpm serve`, open http://localhost:4173. Everything below is synthetic data.

1. **The form.** Click *Load synthetic profile*. Each field shows a label: sensitive (red) or public (green). Unknown fields count as sensitive.
2. **Run it.** Click *Check eligibility*. The middle column lists each computation, where it ran and why:
   - EMI and affordability: *this browser*, because it needs exact figures and no bank policy.
   - Eligibility and rate: *server, bands only*. The policy belongs to the bank, so only coarse bands go out.
   - Risk score on exact figures: *server, encrypted*. The browser makes the keys, encrypts, the server multiplies by its weights without a key, and the browser decrypts. The per-feature breakdown is shown.
   - KYC lookup by name and PAN: *not allowed*. Click *Try sending it anyway*: the egress guard refuses it, and the blocked attempt appears on the right.
3. **What left the browser.** The right column shows every request byte for byte: a ~100 B bands body (`dtiBand`, `incomeBand`, `ageBand`, `loanBand`, `tenureBand`) and a ~306 KB ciphertext. The green line above the log checks the profile's 11 sensitive values against every plaintext request: 0 found.
4. **Offline.** Turn on *Simulate offline*, run again. The result is marked *Provisional*, the risk score waits (it needs the server and is never sent in the clear), and the bands request is queued. Change the loan amount and run again, then turn *Simulate offline* off: the queue flushes and the result switches to *Result* for the profile on screen.
5. **Evidence.** `harness/evidence/2026-12-05-local.json`: 0 of 165 planted values left the browser or reached the server, while the leaky control page leaked 55 of 55. `bench/out/evidence/2026-12-05-tenure-band-run1.json`: bands round trip 0.17 ms p50, encrypted 12–13 ms p50, decrypted label equals the plaintext label 200 of 200. `ENGINEERING.md` has the rest.

At 375 px wide the three columns stack in the same order, with no horizontal scroll.
