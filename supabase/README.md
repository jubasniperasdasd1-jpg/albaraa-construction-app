# Supabase setup — Al Baraa Construction

This directory contains reviewed database migrations for the managed Supabase backend.

## Important status

- The migration in `migrations/202612180001_initial_foundation.sql` is an **additive foundation** committed to `develop/albaraa-v2`.
- It was executed in the `albaraa-erp` Supabase project; the SQL Editor returned success and the four expected tables were confirmed: `organizations`, `projects`, `project_stages`, and `audit_events`.
- It did not import, alter, or delete records from the current Android/browser app.
- Owner-access and cross-account RLS tests, data import, and client synchronization are still pending.
- Do not enable client synchronization until the local backup, auth owner account, RLS tests, and migration have been verified.

## Apply procedure

1. Export a full JSON backup from the current app and keep an offline copy.
2. Confirm the authenticated owner account and create the owner organization row.
3. Test owner access and cross-account denial before production use.
4. Only then implement the local outbox and staged import.

The client must use only the Supabase project URL and publishable key. Never put a secret/service-role key in the app or repository.

## Initial scope

- `organizations`: one organization owned by the current authenticated owner.
- `projects`: normalized project header with a legacy ID field for a later safe importer.
- `project_stages`: project schedule/stages.
- `audit_events`: append-only audit log from the client policy perspective.

Amounts are stored as integer minor units, not floating-point values. The actual legacy data importer and additional ERP tables are deliberately deferred until the JSON backup shape is validated.
