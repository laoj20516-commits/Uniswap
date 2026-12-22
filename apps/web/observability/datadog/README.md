# Datadog Dashboards

## Global UnhandledRejection Triage

Import `global-unhandledrejection-dashboard.json` in Datadog:

1. Go to **Dashboards** -> **New Dashboard** -> **Import Dashboard JSON**
2. Paste file content from `apps/web/observability/datadog/global-unhandledrejection-dashboard.json`
3. Save dashboard

This dashboard assumes telemetry from `apps/web/src/indexEntryPreamble.ts` and uses:

- `@extra.surface:global_unhandledrejection`
- `@extra.error_kind`
- `@extra.error_subkind`

If your service name differs from `interface-web`, either:

- edit the JSON queries, or
- use the `service` template variable after import.
