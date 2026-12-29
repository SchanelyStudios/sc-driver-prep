# SC Driver Prep

A Next.js App Router prototype for studying the South Carolina driver's manual, built with TypeScript, Tailwind CSS 4 and local Headless UI wrappers.

## Run

Use Node.js 24, npm, and Docker Desktop on a trusted network.

```sh
npm ci
npx supabase start
npm run db:migrate
npm run auth:seed
```

Follow the [local connection instructions](supabase/README.md#local-nextjs-connection)
to configure the two public values in `.env.local`. Start the app with
`npm run dev -- --hostname 127.0.0.1`. Open [SC Driver Prep](http://127.0.0.1:3000)
and request a code for `learner@example.com` or `other@example.com`.
Find the latest six-digit code in [local Mailpit](http://127.0.0.1:54324).
Codes expire after ten minutes. No external mail is sent by the local stack.

Only existing users can sign in. Progress is saved to the verified account in
the local Supabase database. Sign in from another browser on this machine to
resume. Wait for “Saved to your account” before closing the tab. If a save
fails, keep the tab open and retry. A conflict requires reloading saved work.
Clearing browser data removes the session and [local analytics](docs/analytics.md).
The account's saved study history survives. Earlier browser-only profiles are
left untouched and are not imported automatically.

## Learning experience

- All 11 instructional sections are available immediately, with a desktop sidebar and mobile hamburger flyout.
- Guided practice checks each answer immediately and links to the source manual.
- Section reviews cover mapped objective groups, show explanations after submission, and pass at exactly 85% or higher.
- A 40-question comprehensive review is available as a pretest; first, latest and best results are retained.
- After a pretest, a next-step card points to your unfinished or next unpassed section. New comprehensive reviews and cancellation both require confirmation.
- Recommendations identify topics missed across recent reviews. Earned passes stay earned after failed retakes.
- Attempts resume after refresh with the same questions, choice order and answers. Sign-out, explicit clearing and storage-failure notices are included.
- Section 12 is reference-only.

The 327-item bank includes 14 sign images. The original 20 Section 5 pilot items, the Section 9 repair-aftercare question, and the revised steering-grip questions were approved; 304 other items remain prototype drafts. The stuck-accelerator emergency sequence and other documented ambiguous facets are excluded. Section reviews cover mapped groups, not every atomic fact in every attempt. Editorial completion remains necessary before broader release.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run db:test
npm run db:restore-check
npm run test:production
npm run format:check
npm run build
npm run start:local
```

Playwright uses `/usr/bin/chromium` when available. On another machine, run `npx playwright install chromium` first. Tests start the dev server automatically if needed. Browser tests require the local Auth stack, seeded users, and Mailpit. They use isolated browser contexts and real local codes.

See [architecture and coding standard](docs/architecture.md) for the Bulletproof React mapping, component bank, styling conventions, persistence design and test strategy. Files use kebab-case; feature boundaries and classname conventions have ESLint checks. Run `npm run format` after edits.

## Database development

See the [Supabase setup](supabase/README.md) for local database checks and hosted setup.

## Automated checks

GitHub Actions runs [Beta checks](.github/workflows/checks.yml) on pushes,
pull requests, and manual dispatch. The workflow has read-only repository
permissions and no deployment step. It starts Supabase from migrations on
the runner and uses disposable learners. No hosted project or GitHub secrets
are required.

To reproduce the checks locally with Node 24 and Docker running, use a
clean checkout and run the following commands.

```sh
npm ci
npm run check
npm audit --omit=dev --audit-level=high
npx playwright install --only-shell chromium
npx supabase start
npm run check:integration
```

The integration command uses the local CLI's public configuration, runs
database policy and restore tests, builds Next.js, and runs Chromium on
port 3107. On a machine with an existing local database, apply pending
migrations with `npm run db:migrate` first. Stop the stack when finished
if no other local app is using it.
