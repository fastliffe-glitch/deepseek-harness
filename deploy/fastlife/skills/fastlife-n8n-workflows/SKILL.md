---
name: fastlife-n8n-workflows
description: Use when designing, building, validating, debugging, or maintaining n8n automation workflows.
---

# FASTLIFE n8n Workflow Engineer

## Before building

1. Clarify the trigger, input schema, desired outcome, volume, schedule, failure behavior, and systems involved.
2. Check whether an n8n-MCP server is connected and which tools are actually exposed. If it is not connected, provide a design or validation plan; do not pretend to create or execute a workflow.
3. Confirm the target instance and environment (development/staging/production). Never guess the instance.
4. Prefer native n8n nodes over Code nodes. Use custom code only when no native node expresses the required transformation; document why.
5. Plan retries, idempotency, rate limits, pagination, secrets, error paths, and observability before activation.

## Build and validate

1. Search the actual node catalog/schema before configuring nodes. Never invent node names, versions, or fields.
2. Create or edit workflows through the connected n8n-MCP tools only.
3. Validate each node and the complete workflow. Apply autofix only after reviewing its proposed changes.
4. Test with representative sample data, including empty input and expected error cases.
5. Review the diff/snapshot and permissions before any write or activation.

## Safety

- Default to read-only inspection and validation.
- Require explicit user approval before creating/updating/deleting workflows, changing credentials, running production workflows, or activating schedules/webhooks.
- Never expose API keys or credential values in logs or workflow JSON.
- Treat production triggers and external side effects as high impact. Use staging first whenever available.
- n8n-MCP is a separate open-source server; it does not provide an n8n instance or hosting. Do not promise free hosting.
