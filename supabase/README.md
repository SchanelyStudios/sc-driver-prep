# Supabase foundation

Supabase verifies learner identity and stores progress in Postgres.
No cloud keys are needed for local testing.

## Local checks

Use Node 24, npm and Docker Desktop. Run these commands from the repository root.

```sh
npm ci
npm run db:start
npm run db:migrate
npm run db:test
```

These pinned CLI commands target local Postgres by default. The database-only
stack uses port 54322. Stop it with `npx supabase stop` when finished.
Keep the local stack on a trusted development machine. The tests insert two
temporary identities and roll back. Never run these fixtures against hosted data.
Use new migrations for schema changes once a migration is shared.

## Access model

Supabase Auth owns identity and email. The server provisions one profile per verified user on first access. Learners can read their own rows only. Direct
browser writes are denied. Server operations must derive ownership from verified
identity, validate assignments and compute scores before persisting results.
Privileged credentials bypass row security and must stay server-side.

The local launcher gets the loopback database connection from the CLI at
startup and passes it to Next.js in memory. Use `npm run dev` or, after a
build, `npm run start:local`. Run local migrations before serving an existing
database volume. The CLI requires access to Docker.

A hosted deployment would require the matching database migration, a private
server-only `STUDY_DATABASE_URL` for the same project as Auth, and a review of
the database role and transport security. Never expose that URL in client
configuration. No hosted deployment is part of the local setup.

## Hosted setup

1. Use an organization you control with MFA enabled. Create a staging project
   near your testers. Use a distinct production project before inviting learners.
   Keep database passwords in a password manager.
2. Disable new user signups and anonymous sign-ins in each hosted Auth project.
   Local config does not configure hosted projects. Keep real data out of staging.
3. Before deploying, review migrations against staging, verify access with test
   accounts, and confirm backups and restore procedures for the chosen plan.
4. During authentication integration, set the project URL and publishable key
   in the matching environment. Keep deployment secrets and database credentials
   out of source control. Configure exact redirect URLs and custom SMTP before
   sending codes to testers.

## Local Next.js connection

For the full local API, use `npx supabase start` with Docker running.
Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in
the ignored `.env.local` using only the local API URL and publishable key from
`npx supabase status`. Do not copy the complete status output into the file.

Run `npm run dev -- --hostname 127.0.0.1`. In development, visit
`http://127.0.0.1:3000/api/dev/supabase`. With no session, a successful check
requires the local profiles query to be denied. The endpoint returns no user
identifiers and is disabled for hosted projects and production builds.
Run `npm run auth:seed` to provision two confirmed example users. The script
only accepts the loopback API and never writes admin credentials to disk.
Local Auth delivers codes to Mailpit. Keep this Docker stack on a trusted
network because local development ports can be reachable from other devices.
Use `npx supabase stop` when finished. Never deploy local mail limits to staging.
The hosted staging configuration in `staging/supabase` is intentionally separate.
