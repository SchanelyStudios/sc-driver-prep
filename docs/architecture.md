# Architecture and coding standard

This prototype uses [Bulletproof React](https://github.com/alan2207/bulletproof-react) as an architectural reference, adapted to Next.js App Router. Reviewed guidance: [project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md), [components and styling](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md), [project standards](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-standards.md), and [testing](https://github.com/alan2207/bulletproof-react/blob/master/docs/testing.md).

## Dependency direction

`app → features/study → components/ui + lib`

- `src/app`: route composition, document metadata, global CSS entry point.
- `src/features/study`: content, types, pure assessment logic, persistence adapter, subscription hook, and feature components. The authenticated study route calls the server-side transition and database modules.
- `src/components/ui`: reusable primitives and local Headless UI wrappers. These never import features or application routes.
- `src/styles/tokens.css`: centralized semantic Tailwind color, typography-family, radius, and shadow tokens.
- Imports target concrete modules. The data module contains actual content assembly, not a feature-wide barrel.

Use strict TypeScript, kebab-case files, explicit variant maps and colocated styles. ESLint enforces dependency direction, disallows Headless UI imports outside the wrapper layer, and rejects literal/template-literal JSX classnames and inline style props. Prettier formats the project. New features should remain independent and be composed at the app layer.

## Component bank

- `Text`: controlled display, title, heading, question, body, small, caption, eyebrow, and metric specs; semantic element selectable separately.
- `Box`: controlled flex direction, gap, alignment, justification, wrapping and semantic container.
- `Card`, `Badge`, `Progress`, `Icon`, `ActionLink`: recurring visual language.
- `Button`, `EmailField`, `ChoiceGroup`, `Dialog`, `Disclosure`: local wrappers around Headless UI interactions.

Class strings belong to a file-level styles/variants constant. Prefer existing variants over ad hoc typography. Feature code can compose shared primitives but should not depend on Headless UI directly. Keep the palette semantic; change token values to retheme the application. No external font requests or image services are required.

## Content and assessments

The bank contains 327 original practice items from the reviewed planning package, including 14 extracted warning-sign assets. Only the original 20 Section 5 pilot items, the Section 9 repair-aftercare item, and the revised steering-grip items have user editorial approval; the other 304 remain prototype drafts. All sections are available for prototype development, not a claim of public-release editorial completion. Source identity and content version travel with every attempt.

Section reviews cover each mapped objective group and fill to the section target. This is not exhaustive atomic-fact coverage. Section 6 and the 40-question comprehensive review require an image question. The comprehensive blueprint samples all 11 instructional sections; Section 12 is reference-only. The disputed steering range, brake-failure engine-off steps, stuck-accelerator recovery sequence and school-bus resumption wording remain excluded. The approved stuck-accelerator question covers repair before driving again.

Passing uses `correct * 100 >= total * 85`; rounding never determines passing. Review responses may change until submission. Unanswered responses count as incorrect after explicit confirmation. Practice answers lock when checked and never grant a pass. Earned section passes survive failed retakes.

## Account persistence

The Next.js study API verifies each session with Supabase Auth. The server
uses the verified ID to scope all database access. The browser supplies its
expected account ID as a mismatch check. Its input is a validated action,
never an entire profile or a score. The server assigns questions and computes
results. Question snapshots include explanations and answer keys for the study
UI, so this is suitable for self-study, not a proctored assessment.

The server locks the learner profile within a Postgres transaction. A profile
revision protects related changes across tables. A retry of the last committed
request returns the saved state. A stale revision produces HTTP 409. Each
attempt has its own revision for tracking changes. A checked practice answer
stays locked, taught questions remain ungraded, and a failed retake cannot
remove a prior pass. Per-question responses omit immutable question snapshots.

The browser serializes actions in memory and renders confirmed progress.
A failed request keeps pending actions for retry while the tab stays open.
There is no offline write queue on disk. Resetting progress removes the
signed-in learner's attempts, answers, and milestones across devices.
Legacy browser data remains separate.

## Validation

Native Node tests exercise assessment boundaries, coverage, randomization, response locking, pass retention, baseline retention, recommendations and saved-data validation. Playwright uses the real browser, Headless UI controls, local Mailpit and Supabase for learning flows, navigation, reloads, profiles and error handling. It uses system Chromium in the cloud environment; elsewhere run `npx playwright install chromium` once.

## Dashboard flow and instrumentation

The dashboard shows open sessions, milestones, and best score first. Before a completed pretest it promotes a starting-point review; afterward it recommends the last unfinished section or the next unpassed section. Individual section tiles are hidden; the sidebar remains the section navigator. New comprehensive reviews require confirmation, while resumes do not. Explicit cancellations retain a canceled attempt record but never affect scores, baseline or recommendations.

Instrumentation is a typed local-only feature module with a bounded event queue and an optional transport seam. It records question interactions, submitted answers, review durations, pause/resume boundaries and first-section milestones. No URL is configured and no remote analytics are sent. See [analytics schema and integration](analytics.md) for timing semantics, privacy boundaries, retention, migration and an opt-in HTTP transport example.

## Local reliability checks

Run `npm run test:production` with Docker and the local Supabase stack running.
It builds the application, starts an isolated loopback server on port 3107,
and tests real email codes using Mailpit. Playwright creates disposable
learners and removes them after each test. Browser traces are disabled to
avoid recording session credentials. Keep failure screenshots private.

The study API accepts JSON commands up to 4 KiB with a dedicated request
header. It checks browser fetch metadata and the authenticated account.
Responses, including errors, are marked private and non-cacheable. A lost
response can be retried with the same request ID. A competing edit requires
a reload. Background timing updates do not advance the profile revision.
A database lock timeout returns a retryable error. A missing session hides
private study data and prompts the learner to sign in again.

Run `npm run db:test` for access policies and deletion cascades. Run
`npm run db:restore-check` to create two disposable databases inside local
Docker, apply migrations, populate synthetic records and restore a logical
dump. The rehearsal compares all five tables and verifies grants and policies.
The Auth schema is a minimal fixture. This does not back up any learner data
or exercise a hosted provider's Auth restoration. Before launch, verify the
hosted backup policy and rehearse recovery separately.
