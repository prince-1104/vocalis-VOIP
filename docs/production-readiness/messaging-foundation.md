# SMS campaign foundation

## Architecture audit and decisions

The pnpm workspace runs an Express 5 TypeScript API, PostgreSQL with Drizzle, a separate LiveKit agent, and React frontends. The API bundles deployable CommonJS entrypoints. Database changes use committed SQL, snapshots and a journal. Startup verifies compatibility before enabling background jobs. The new module follows that path.

Existing voice campaigns use PostgreSQL claims, advisory locks and an API-process scheduler. CRM webhooks have their own dispatcher. LiveKit has a separate worker, gateway and Docker Compose stack. The Redis service in that stack disables persistence. There is no shared API BullMQ worker or connection manager to extend. The messaging API adds no timer or worker startup hook.

Dashboard JWTs resolve to database-backed tenant sessions. Messaging takes the tenant and owner from that session. Managers can prepare campaigns and templates. Admins can also configure mock senders and record consent. The existing superadmin policy still requires a tenant context on these routes.

Contacts belong to an owner user. Each messaging consent links both the tenant-owner pair and the contact-owner pair through composite foreign keys. Existing CRM agents and external CRM configuration serve different purposes. Voice campaigns, conversation messages and dialer suppression records have different lifecycles and are kept separate.

Existing Twilio voice credentials use the application credential codec. Messaging accounts store sender metadata only. The API exposes no provider-token field. The messaging router forwards sanitized operation errors to the existing Pino-backed error handler because database errors may include bound parameter values.

## Data and API

Migration 0012 creates eight tenant-owned tables. Accounts and templates describe the sender and content. Contact consents record the current phone, source, decision and timestamp. Campaigns reference one account and template. Recipients reference a campaign and consent, with one normalized phone per campaign. Composite foreign keys enforce tenant ownership throughout.

Attempts hold the provider SID, delivery status and classified failure details. Events record status observations. The outbox holds durable work references and availability timestamps. Attempts, events and outbox rows each have tenant-scoped idempotency keys. Campaign scheduling and outbox availability use PostgreSQL timestamps with time zone.

Campaigns start in draft and recipients in pending. PostgreSQL triggers enforce transitions on direct writes. Revocation marks outstanding pending, queued and retry-scheduled recipients opted out in the consent transaction. Recipient admission checks consent and sender approval under row locks. Re-consent does not reopen terminal recipients.

Under `/api/messaging`, the foundation supports creating mock accounts, templates, consent records and draft campaigns, listing a tenant's campaigns, and enrolling a recipient by consent ID. The module lives in `artifacts/api-server/src/messaging/`. Its files are `router.ts`, `campaigns.ts`, `domain.ts`, `config.ts` and `provider.ts`. The mock provider returns repeatable synthetic IDs and can simulate transient or permanent failures. Unknown delivery statuses become `requires_review`.

## Configuration and future execution

| Variable | Default | Behavior |
| --- | --- | --- |
| MESSAGING_ENABLED | false | Enables the authenticated foundation API when true |
| MESSAGING_PROVIDER | mock | Mock is the only accepted value |
| SMS_LIVE_SENDING_ENABLED | false | Startup rejects true |
| SMS_RATE_LIMIT_PER_HOUR | 500 | Shared allocation for the future worker |
| MESSAGING_DEFAULT_REGION | US | Validated using libphonenumber metadata |

Optional positive integer settings are `SMS_TENANT_RATE_LIMIT_PER_HOUR`, `SMS_SENDER_RATE_LIMIT_PER_HOUR` and `SMS_PROVIDER_ACCOUNT_RATE_LIMIT_PER_HOUR`. All campaigns and worker replicas must share the global allocation. Before dispatch, the future dedicated BullMQ worker must atomically reserve against global and applicable narrower buckets in the messaging Redis namespace, recheck consent and approval, and reconcile ambiguous provider outcomes. PostgreSQL outbox rows are the durable intent. Redis durability, restart recovery and measured throughput need verification before enabling execution.

The consent model stores the latest decision. A future live integration needs verifiable consent evidence and history, inbound opt-out handling, operational sender approval and protected provider credentials. Mock sender approval is a local administrative setting. No carrier approval or delivery is implied.

## File inventory

| Area | New or modified files |
| --- | --- |
| Messaging API | Five module files listed above, API `src/app.ts` and `src/index.ts` |
| Models | `lib/db/src/schema/messaging.ts`, `contacts.ts`, `tenants.ts`, `index.ts` |
| Migration | `lib/db/src/migrations.ts`, `lib/db/drizzle/0012_messaging_foundation.sql`, `meta/0012_snapshot.json`, `meta/_journal.json` |
| Dependencies | `artifacts/api-server/package.json`, `pnpm-lock.yaml`. US phone validation is the only added runtime dependency. |
| API tests | `messaging.test.ts`, `run-tests.mjs`, `migrations.test.ts`, `postgres-migrations.test.ts`, `postgres-vobiz-sip.test.ts`, `deployment-smoke.test.ts` under `artifacts/api-server/test/` |
| Report | This document |

## Verification and readiness

The final results by API suite total **310 passed, zero failed, skipped or cancelled** across 19 suites, including seven messaging tests. This aggregates the sequential suite runs with the final messaging and deployment smoke reruns. The initial parallel run exposed an adoption issue and two file-level timeouts. The SQL now handles objects already installed by Drizzle push. A subsequent smoke run overlapped an API rebuild and encountered missing bundles. All four deployment smoke tests passed when run after the build.

Workspace typechecking and the API build passed. Migration 0012 applied to the private local development database and the CLI reported ready, zero pending and zero missing objects. Destructive test scenarios used separate disposable loopback databases. Production data was not accessed.

The host Windows Node 22 worker run passed 84 of 85 tests. The process-spawn observer test failed there. The offline project Linux worker image passed all 85. The image run verifies that image's worker fixtures. Messaging introduced no edits to the voice worker, call scheduler, Twilio calling routes, LiveKit media pipeline or Docker stack. Existing voice reliability investigations remain separate.

Phase 1 is ready for a Phase 2 implementation review. Runtime rate enforcement, scheduling, retry execution, crash recovery, callback reconciliation and observed 500-per-hour throughput are future work. All verification used local fixtures and the mock messaging provider.
