# Hosted portal and recovery

Vercel serves Vite and routes /api/* to api/index.js. Express validates form data, resizes photos and hashes passwords before server-only requests to a fixed Supabase REST function. The app keeps the same routes locally with SQLite. No production request depends on a writable Vercel filesystem.

## Environments

| Environment | Database | API entry |
| --- | --- | --- |
| npm run dev | data/demo.db | server/main.js |
| npm start after build | data/portal.db | server/main.js |
| Vercel migration branch | campus_preview | public.campus_preview_api |
| Vercel production | campusfind | public.campusfind_api |

Each hosted environment needs its own server-side CAMPUS_KEY and the project's SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Never prefix the variables with VITE_. The key is a random 32-byte value encoded as hex. Its SHA-256 digest of the UTF-8 hex text is held in the corresponding private config table. Provision a new key when rebuilding a fresh project. Changes to keys must be coordinated with a redeploy. The private tables have RLS and grants limited to a non-login application role. The public function requires the server key even when a publishable key is available.

The migrations are already applied to the dedicated Supabase project. They intentionally refuse to replace an existing schema. Keep both private schemas out of the Data API schema list. Photos are stored as bytea alongside reports, so the same database backup covers photos.

## Tests

Run npm test for disposable SQLite tests. With credentials for a fresh, isolated test schema only, set TEST_SUPABASE=1 and run npm test to exercise the preview adapter. This creates test accounts, requests and items. Never supply production credentials to a test process. The browser flow uses two separate sessions to upload a report, save it, claim, review, collect and confirm the dashboard entry. Use fictional data.

checks/restore.sql runs a transactional logical copy and comparison of the five preview data tables. All temporary data is rolled back. This checks data fidelity, not disaster recovery from a lost project. checks/rollback.sql is an initial schema drill for an empty disposable database only. It renames the schema during testing and must never run on a live database.

## Roll back a bad release

1. In Supabase SQL Editor, run recovery/pause.sql and confirm writable is false. Listings stay readable. Allow in-flight writes to finish. Keep the working site and database until recovery is verified.
2. Identify the last working Supabase-compatible deployment in Vercel. Use Instant Rollback only for a known working production deployment. The original 6aa6e7d static deployment has no API. Do not select it as a hosted recovery target.
3. If rollback is unavailable, open a new Git branch from main. Restore the tracked release files from the known-good Git tag campusfind-cloud-v1, inspect the diff, test in a protected preview and merge the recovery PR. Reuse compatible credentials. A Git tag is independent of Vercel retention.
4. Check the homepage, /api/portal JSON and photo loading. Confirm the expected database counts and private access controls. Run recovery/unpause.sql and verify a handoff. Keep writes paused if checks fail.

The park and resume scripts are a last resort for isolating the schema after stopping traffic. They preserve rows but break the API until the original name is restored. Do not run migrations while parked.

## Data protection

A deployment rollback does not restore deleted or changed data. On the free plan arrange regular encrypted, off-site PostgreSQL exports. Include users, sessions, items, saved, claims and associated sequences, restrict access to the exports, and rehearse restoring into an isolated project before relying on them. Never commit exports or database URLs. Reconcile newer writes before moving traffic to a restored database. Rotate credentials after a compromise.

The local database is separate. No local demo data is automatically copied. A local fallback can run from commit 6aa6e7d with the original SQLite file. Stop local writes, back up the database and sidecars together, then verify integrity on a separate copy. Local guest cookies are bound to their original domain.

## Listing moderation

New items default to Pending. Each environment has its own private moderators table. Grant membership only to a verified registered user ID through the SQL editor. The backend role has SELECT only on this table. Do not grant a role from a client-supplied flag or hardcode an account name in a migration. Preserve the moderators table, review state and reviewer IDs in backups.

Keep the database review checks in place during any application rollback. Older builds cannot review submissions. Pause writes before changing schema versions and do not restore an earlier API function that would expose unreviewed listings. Check that an anonymous session cannot fetch pending listings or photos before resuming writes. For the optional isolated preview API test suite, supply TEST_ADMIN and TEST_PASSWORD for an existing preview moderator. Never store them in Git.
