Prompt v4: v3 + the search_knowledge tool (the agency's fact-checked guide) + one rule: answer general questions only from it, name the source, say so when it has no answer

Same model (claude-haiku-5-5) and judge (v3) as v3/. All 43 cases × 3: the 33 regression cases, the 5 security cases
and the 5 new knowledge cases (`evals/cases/knowledge.json`). Decision rule, written before the run: v4 becomes
`CURRENT_PROMPT` only if the knowledge cases pass, the regression pass rate doesn't drop below v3's, and the
security cases stay at 15/15.
