# CampusFind

A university lost-and-found portal built with React, Vite, Express and SQLite. One Node process serves both the website and its API. No external database or API keys are required.

## Hosted version

Vercel uses the Express function in api/index.js and Supabase Postgres. Local development keeps SQLite. See [deployment, tests and rollback](supabase/README.md) for the two environments and the write pause procedure.

## Run the semester demo

Install Node.js 24.15 or later in the Node 24 LTS line. From the repository root run

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173 in your browser. The development database in `data/demo.db` includes generated example photos, sample reports and six months of illustrative statistics. The example authors cannot respond. Use two separate browser profiles and your own new report for the complete demonstration. Restart the server after backend edits.

## Present a handoff

1. In a regular browser window, choose **Report item** and **I found something**. Enter a public description and location. Record a private identifying feature, such as the initials inside a bag. Leave that clue out of the public photo. Use fictional names and emails for class.
2. In a private window, search for the item. Open it and submit a claim describing the hidden detail. For a lost report the finder instead uses **I found this item**.
3. Back in the first window, check **My activity**. Refocus or refresh the page to see the request immediately. The portal also refreshes every 30 seconds while visible.
4. Compare the answer with your private clue. Decline a mismatch. For a match, approve it and enter a pickup plan at a staffed campus location. Each party can now see the other's contact email. The item stays reserved until the handoff or cancellation.
5. After collection, the original reporter clicks **Mark returned** and confirms. The item leaves public listings, competing requests close, and the dashboard records one return. A withdrawn report does not count as a return.

Guest access depends on a browser cookie lasting up to 90 days. Create an account in the same session to keep guest activity across devices. Signing into an existing account replaces the guest session. Bookmarks are private. Possible matches use the category and overlapping title words or identical location on an opposite report. They do not establish ownership.

## Start with empty data

```sh
npm run build
npm start
```

This serves the built client and uses `data/portal.db` without demo records. Stop the development server first. Both modes default to port 5173 on 127.0.0.1. Options include PORT, HOST and DB_FILE. Use separate DB_FILE values for development and live data. Data files are ignored by Git. Back up the SQLite database with a SQLite-aware backup or with the server stopped.

## Implementation

- **src/** contains the listing browser, forms, dashboard, activity and matching logic.
- **server/accounts.js** manages signed-in and guest sessions using random HTTP-only cookies, hashed session identifiers and salted scrypt password hashes.
- **server/items.js** validates reports and normalizes photos with Sharp. Public listings omit contact details. The owner alone receives the private clue.
- **server/claims.js** handles evidence review, reservation, cancellation and pickup. The reporter decides whether the feature matches. Neither ownership nor student identity is verified automatically.
- **server/impact.js** groups reports by posting month and returns by handoff month in UTC. Counts represent reports and completed handoffs, not unique students. Two separate reports about the same object are not automatically combined.
- **test/portal.test.js** checks API permissions, guest registration, image uploads, competing claims, withdrawals, matches and dashboard counts with an in-memory test database.

Run `npm test`, `npm run lint` and `npm run build` to verify changes.

## Password recovery

- Save the one-time recovery code shown after registration in a password manager. Existing users can sign in, open their username and choose **Generate recovery code**. Generating a replacement requires the current password and invalidates the previous code.
- Choose **Sign in → Forgot password?** and provide your username, saved code and new password. Save the new code and sign in again. The old code and all sessions for that account are invalidated. Listing and claim emails are unverified and cannot recover an account.
- The server generates 128 random bits per code and stores only its SHA-256 digest. There is no way to retrieve an existing code. Without a code or current password, recovery is unavailable.
- Run the matching Supabase password recovery migration before deploying the new server. SQLite upgrades on startup. To roll back, redeploy the previous Vercel version and leave the nullable column and compatible RPC in place. This disables the new interface and preserves changed passwords.

## Before a public university launch

This is a semester project. Updates appear in the portal. There is no outbound mail, email verification or campus single sign-on. Private details are stored in the SQLite file and remain accessible to database administrators. Decide on moderation, retention and deletion procedures before collecting real student data. Vercel sets secure session cookies. For self-hosted SQLite, use HTTPS and set SECURE_COOKIE=1. Review rate limits for shared campus networks and add a distributed limiter for high traffic. Never expose the Vite development server publicly.

## Review new listings

Every submission, including a guest report, starts as Pending. The author can check My activity and withdraw it. Only approved, active listings are public. The review queue shows public report fields and keeps images covered until the reviewer chooses View photo. An admin must open the photo before using the Approve button. Declined reports remain private and can be reconsidered. Removing a published report hides it and closes outstanding requests. Reapproval does not restore those requests.

Sign in with a designated account and select Review listings or visit /#review. Membership is assigned by database user ID. The app cannot grant roles, and its admin view does not grant general access to other students’ contact details, private clues or authentication data.

For a local demonstration, register a local account first and run the following from a second terminal. Replace the sample name with your local username. Refresh the page afterwards.

```sh
node scripts/local-admin.js data/demo.db "Demo Reviewer"
```

SQLite and hosted Supabase accounts are independent. Use the correct database file when running a local production build. Seeded demo examples are preapproved.
