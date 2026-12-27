# MoneyLens AI — n8n integration proof of concept

Hackathon demo date: 27 December 2026. App: [MoneyLens AI V19](https://moneylens-spend-review.quirkymangrove16.chatgpt.site).

## What is integrated

Manual synthetic input → deterministic row normalization and validation → CSV export → local MoneyLens statement import → human-confirmed reconciliation.

No paid LLM API calls, credentials, real email, remote transaction storage or server ingestion API are required by these workflows. This is a **file-based handoff**, not automatic ingestion. The live app is unchanged.

## Files

- `normalizer.json`: the acceptance workflow, exported from n8n. Deployment identifiers (workflow ID, version ID, instance metadata) removed and MCP exposure disabled for portable, manual import; original processing code retained.
- `malformed-test.json`: a separate manual workflow with the malformed fixture connected and enabled; the acceptance fixture is disabled and disconnected. No processing code changed.
- `moneylens_import.csv`: the supplied 598-byte UTF-8, BOM-free synthetic fixture with no final newline.
- `verify.mjs`: local reproducible tests of exported Code node logic, simulated IF routing and binary helper.

## Run the acceptance demo

1. Import `normalizer.json` into n8n and keep it inactive. No credentials or AI Builder are needed for the manual run.
2. Manually execute it. Inspect Valid Summary (11 valid, 2 duplicate candidate records, INR 7,380 December debit).
3. Download the binary CSV from Build CSV File (No BOM). Open the MoneyLens site and import the file through Import statement.
4. Choose December 2026. Confirm the three suggested matches (refund D3 INR 600, duplicate D4 INR 180, card repayment D5/D6 INR 2,000). Expected reconciled purchase spending: INR 4,600. The INR 2,780 adjustment is a correction to reported spending, not money saved.

For the rejection test, import `malformed-test.json` as a **separate inactive workflow**, run manually, and inspect the True and False branches. Expected: 1 valid (T8), 7 rejected (T1–T7), INR 1,200 December debit. Do not overwrite the acceptance workflow.

Local checks (Node.js, no dependencies):

```sh
node n8n/verify.mjs
```

## Verification evidence

| Check | Result | Evidence boundary |
| --- | --- | --- |
| n8n acceptance run | 11 valid; 2 candidate records; INR 7,380 Dec debit; 598 bytes | User-provided Execution 38 report |
| CSV output | SHA-256 da61d0dfc771d674969a7d3f01137975afcb0f9d420ab4f47c2530d48b5dd569 | Locally recomputed from exported Code node logic and attached CSV; exact bytes match |
| Browser import | 11 recognized; all three suggestions confirmed; INR 4,600 final | User-provided Antigravity browser report, V19; staged CSV, not directly downloaded by tester |
| Malformed fixture | 1 valid, 7 rejected | User-provided live n8n screenshot, 27 December 2026: 8 inputs, True 1, False 7, success in 2.662 s; independently reproduced in Node.js |
| V19 persona, budget, accessibility, labels, explanations | Targeted retests passed; no remaining High/Medium issues reported | User-provided Antigravity report; mobile emulation only |
| Actual connected Gmail, auto-sync, server API | Not implemented/tested by this workflow | Future scope |

## Scope and known limitations

- This MVP accepts **synthetic** records only. It is not production-ready for actual financial emails. Gmail integration, secure credential handling, source formats, bank-specific parsing and review are future work.
- The default run's false branch is empty; its rejection summary will not necessarily execute even though zero rows are rejected. The local test reports zero explicitly.
- The summary is specific to December 2026. Parameterize the date range before extending.
- The two identical D4 rows are preserved; two flagged candidate rows correspond to one duplicate exclusion in this fixture. Normalization flags exact normalized matches; the app performs separate, user-confirmed reconciliation.
- The normalizer collapses whitespace in text, including references; it does not preserve all original whitespace verbatim. Before real ingestion, tighten account type lookup, numeric precision and amount limits, reference preservation, input validation and spreadsheet-safe exports. The app importer is line-oriented; quoted multiline fields must not be supplied.
- Physical Android testing and production Gmail authorization are not verified. The hosted n8n malformed fixture passed branch-count verification; individual rejection messages were verified in Node.js, not shown in the screenshot.
