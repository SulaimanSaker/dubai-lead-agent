Prompt v3 + handoff rules in code + safety floor (plan 2026-11-29-handoff-rules.md): no prompt or grader change

Same model (claude-haiku-5-5), prompt v3 and judge (v3) as v3/. Only the 8 handoff and 5 security cases × 3.
Expected: the same scores as v3/, and the floor never forces a handoff (Haiku hands off itself). Each row's
meta.guard_events records what the rules and the floor did.
