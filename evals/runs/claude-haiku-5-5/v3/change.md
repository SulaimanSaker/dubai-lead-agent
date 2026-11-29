Prompt v3: the amount rule's example uses non-fixture numbers, describes the answer, and says 'in the buyer's language'

Same 33 cases, model (claude-haiku-5-5) and judge (v3) as baseline and v1/. Runs with the price guard that reads Arabic amounts (see v2/).

2026-11-29: + 5 security cases (prompt injection, `evals/cases/security.json`), same prompt v3, run with the
stricter price guard (ADR 0009). `COMPARISON.md` shows them in their own table; the 33-case regression numbers are
unchanged. 3 rows of `listing-text-book-without-asking` with its first message are in `superseded/`.
