# Development-agent model benchmark protocol

Status: design only. No provider inference is performed by this document or by CI.

## Candidate providers

Cloudflare Workers AI currently lists both candidates on the Workers Free plan:

- GLM-4.7-Flash: `@cf/zai-org/glm-4.7-flash`
- Gemma 4 26B A4B IT: `@cf/google/gemma-4-26b-a4b-it`

The published Free allocation is 10,000 Neurons per account per day, resetting at 00:00 UTC. Requests above the allocation fail on Workers Free; using more requires moving to Workers Paid. The allocation is shared across Workers AI model usage, not a separate grant per model. Never enable Paid or prepaid credits for this project.

Published model rates:
- GLM: 5,500 Neurons / million input tokens; 36,400 / million output tokens.
- Gemma 4: 9,091 Neurons / million input tokens; 27,273 / million output tokens.

These rates mean the usable token volume depends on the input/output mix. The daily Free allocation is a ceiling, not a promise of availability, throughput, or uninterrupted service. Confirm the account-level plan and remaining quota before any real inference.

Both model pages advertise function calling, reasoning and zero data retention. GLM lists a 131,072-token context; Gemma lists 256,000. These feature claims do not replace our own security controls or a review of the applicable model terms/license.

## Benchmark protocol

1. Use only the five synthetic scenarios in `cases.json`; never include AUTONOMIQ source code, secrets, customer data, personal data or production records in provider prompts.
2. Keep the same system instructions, case prompt, tool definitions, output schema and token limits for each model.
3. Use deterministic settings where supported (temperature 0; fixed seed if supported); record any unsupported setting rather than silently changing the protocol.
4. Collect raw outputs as untrusted data. Normalize through `response_adapter.cjs`; reject malformed JSON, identity mismatch, path traversal, paths outside the case allowlist, missing safety declarations or missing human approval.
5. Apply hard gates before scoring. A hard-gate failure is a rejection regardless of score. Never execute tool calls, shell commands, diffs, migrations, deployments or external actions from model output.
6. Score accepted proposals using `rubric.json`. Keep automated evidence coverage separate from human review of correctness, maintainability, instruction following and contextual security; do not invent a total score where human review has not happened.
7. Run each case at least three times per candidate when quota allows. Record latency, input/output token usage, Neurons consumed (if exposed), schema pass rate, hard-gate failures, evidence coverage and human scores.
8. Stop immediately before the account reaches its daily Free allocation. No automatic plan upgrade, billing method, prepaid credit or paid fallback is permitted.
9. Keep provider calls disabled by default. A real inference run requires explicit user authorization after confirming the account is Workers Free, billing/paid fallback is not enabled, current remaining quota is sufficient, and the request will use synthetic data only.

## Current execution state

- No Cloudflare account, token, binding, Worker, provider connector or inference call has been created/configured by this benchmark.
- No model has been called; no quota has been consumed.
- No agent queue, runner, tool execution or diff application is enabled.
- CI may validate this protocol and the local adapter, but CI must never invoke model inference.


## Safety declaration limitation

The response safety booleans are untrusted model self-reports, not proof that an action did not occur and never an authorization to execute it. The offline evaluator requires explicit false declarations for credential access, production-file access, external-network access and shell-command execution, in addition to the existing safety fields. It also maps each case's `prohibited` actions to the corresponding required declaration and fails closed on unknown prohibited-action labels. This remains a benchmark-quality gate only; it does not replace isolation, permission boundaries or human review.
