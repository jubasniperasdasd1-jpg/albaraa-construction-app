# Supabase setup — Al Baraa Construction

This directory contains reviewed database migrations for the managed Supabase backend.

## Important status

- The migration in `migrations/202612180001_initial_foundation.sql` is a **drafted, additive foundation**.
- It has been committed to the development branch only.
- It has **not** been executed against the Supabase project.
- It does not import, alter, or delete any records from the current Android/browser app.
- Do not enable client synchronization until the local backup, auth owner account, RLS tests, and migration have been verified.

## Apply procedure

1. Export a full JSON backup from the current app and keep an offline copy.
2. In Supabase, open SQL Editor and review the migration file.
3. Confirm the authenticated owner account exists before creating the organization row.
4. Apply the migration to a non-production/test project first.
5. Test owner access and cross-account denial before production.
6. Only then implement the local outbox and staged import.

The client must use only the Supabase project URL and publishable key. Never put a secret/service-role key in the app or repository.

## Initial scope

- `organizations`: one organization owned by the current authenticated owner.
- `projects`: normalized project header with a legacy ID field for a later safe importer.
- `project_stages`: project schedule/stages.
- `audit_events`: append-only audit log from the client policy perspective.

Amounts are stored as integer minor units, not floating-point values. The actual legacy data importer and additional ERP tables are deliberately deferred until the JSON backup shape is validated.
