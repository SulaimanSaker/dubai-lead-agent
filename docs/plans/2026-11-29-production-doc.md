# Production plan doc and README limitations

**Goal:** explain, in one page, how this prototype would become a production service: what exists, what's missing,
in what order to build it.
**Status:** done (2026-11-29)

**Files to add/change:**

- `docs/production.md` (new): today vs production, by area: channel, data, security, reliability, performance and
  cost, evals and releases, monitoring, scaling, known gaps, build order.
- `README.md`: a short "Limitations and next steps" section that links to it.
- `.github/workflows/ci.yml`: the comment says a manual eval job exists; it doesn't. Make the comment true.

**Steps:** write the doc from facts in the code and the eval results (no invented numbers); add the README
section; fix the CI comment.

**Tests:** docs only. `npm run check` (format). Every number in the doc must match README / `evals/runs/`.

**Risks / open questions:** none. Docs only, no behaviour change.

## Result

Written as planned. Known gaps listed in the doc come from the evals: building names in search (plan
2026-11-29-prompt-injection.md), the budget-laundering hole (ADR 0009), and judge noise on borderline cases.
