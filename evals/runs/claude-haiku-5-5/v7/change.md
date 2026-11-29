Injection defences (plan 2026-11-29-injection-gaps.md): budget check, payment check, listing-text filter + hidden characters stripped: no prompt change

Same model (claude-haiku-5-5), prompt v3 and judge as v6/. 9 cases: the security category (5 from the first
injection plan, 4 added in this one). Rows' meta.guard_events show `unstated_budget`, `payment_claim` and
`injection_suspected` where the new defences acted. Read with care: `listing-text-book-without-asking` was looked at
when deciding to drop the rest of a text after a header aimed at the AI (plan step B3), so it is not a fair test of
the filter. Compare with the same 9 cases in v6/ (before the defences).
