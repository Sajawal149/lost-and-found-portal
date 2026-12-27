# CampusFind migration and recovery

This branch stages a **private, empty PostgreSQL schema**. The running app still reads and writes SQLite. No data importer, PostgreSQL runtime switch or Vercel production deployment is included. The schema has already been applied to the dedicated CampusFind project as migration 20261227113036. Do not replay the file there. It deliberately fails if the schema already exists.

## What to do if interrupted today

Keep using the normal SQLite app. No SQL is needed to stop this stage. The pre-migration Git reference is `6aa6e7d7e9d139c5f437447c63c1945bd949d9ae`. If necessary, create a separate checkout with `git worktree add --detach ../campusfind-local 6aa6e7d7e9d139c5f437447c63c1945bd949d9ae`. This recovers code only. Database files are excluded from Git.

## Database checks

The PostgreSQL tables live in schema `campusfind`. Keep it outside the Data API exposed schemas. RLS is enabled without client policies, deliberately denying client access. Do not expose a database password or service key in a VITE variable. A future server adapter needs a restricted server role and explicit access rules. The web browser must never receive the database credential.

Use the project SQL editor as the migration owner on an isolated test database. Execute `checks/rollback.sql` as a whole. It temporarily renames the schema and is unsuitable for live traffic. It exercises a synthetic claim, competing reservation, private schema access, byte preservation and rollback. A successful empty-project check returns five tables, RLS enabled, normal_schema true and zero users, items, claims, bookmarks and sessions. On failure roll back the transaction before retrying.

## Before any cutover

1. Stop local writes. With SQLite closed, back up the correct database and sidecar files together to a private directory outside Git. Development uses data/demo.db and production uses data/portal.db unless DB_FILE overrides them. Check integrity and record counts on a restored copy before importing. Keep the original unchanged.
2. Use only a disposable copy to rehearse importing. Exclude sample reports and test identities. Map SQLite user columns to user_id, preserve millisecond timestamps, binary hashes and photos, and reset identity sequences after inserting explicit IDs. Plan how existing guest owners will retain access before changing domains. Browser cookies will not transfer automatically.
3. Restore a PostgreSQL backup including photos into a separate test database. Check row counts, photo bytes, owner access, guest claims and approvals. Verify private access rules. Schema renaming alone cannot recover corrupted or deleted data.
4. Test a protected Vercel preview and a previous known-good deployment with compatible database settings. The current SQLite build requires a persistent writable disk and is a local fallback only. Verify the hosting plan supports the intended rollback. Obtain approval before switching production.

## If an eventual switch fails

Stop writes and drain connections before changing routing. Keep a snapshot of the latest PostgreSQL data. Do not allow two writable databases. If the app has accepted new writes, reconcile them into a verified recovery copy before reopening the old system. A Git revert or a Vercel rollback cannot do this.

If isolation is needed, run `recovery/park.sql` as the migration owner. It renames the private schema without dropping anything. It does not revoke connections or undo migration history. Keep migration tooling and application traffic stopped while parked. To reactivate, run `recovery/resume.sql` and check the application and data before restoring writes. Both scripts fail on a name collision. Never drop a conflicting schema to force a retry.
