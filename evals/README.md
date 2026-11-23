# Assistant-context evals

Checks that Lumina gives the AI assistants enough context to act on what the
user means by "this", "here" or "this section". Each scenario sets up the editor
(a selection or a cursor position in `fixtures/field-notes.md`), sends one
message through the real Claude CLI in a temporary folder, and grades the result
by diffing the file. Grading is deterministic: no LLM judge.

Nothing runs these automatically; `just test` covers the context block itself
for free (`test/llm-context.test.js`). Run the evals when you change the context
format, the system-prompt note, or the assistant wiring.

```sh
just eval                               # context condition, 5 sessions
just eval --only duplicate-sentence     # one scenario
just eval --model haiku                 # several times cheaper; weaker signal
just eval --baseline                    # also rerun the legacy condition
just eval --runs 3                      # check flakiness
```

Most of the cost per session is Claude Code's own system prompt and tool
definitions, not the fixture, so cost scales with the number of sessions.
If the CLI is signed in with a Claude subscription, usage counts against the
plan; the `total_cost_usd` it reports is then an estimate.

Conditions:

- **legacy**: what Lumina sent before 2026-11-23, a system prompt naming the
  file plus the user's message alone.
- **context**: the current integration, the `<editor_context>` system note from
  `src-tauri/src/lib.rs` plus each message prefixed by `formatEditorContext()`
  from `src/llmContext.ts`.

Scenarios live in `scenarios.mjs`. A scenario's `expect.range` is the original
line range the edit must stay inside; `expect.edit: 'none'` means the
assistant must answer without editing. Results are written to `evals/results/`
(ignored by git). The grader itself is unit-tested in `test/evals-grade.test.js`.

Baseline (2026-11-23, Claude CLI 2.1.330, default model):
legacy 0/5, context 15/15 (3 runs), about $0.08 per session.

The editor MCP server has its own end-to-end check against the real CLI:
`cd src-tauri && cargo test claude_cli_calls_the_editor_tools -- --ignored`.
