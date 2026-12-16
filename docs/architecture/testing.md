# Testing

## Commands

| Command | Runs |
|---------|------|
| `npm test` | every project: `unit`, `e2e`, and `db` |
| `npm run test:unit` | `unit` project only (no DynamoDB, no `e2e` paths) |
| `npm run test:e2e` | `e2e` paths (`e2e` project, plus `*.db.spec.ts` under `e2e/`) |
| `npm run test:db` | `dbmodels` paths in the `db` project |
| `npm run test:e2e-stripe` | Stripe e2e (`STAGE=e2e-test`, needs a Stripe test key) |
| `npm test -- path/to/file.spec.ts` | one file, in whichever project matches it |

CI runs `npm run test:unit` without Java, and `npm test` for the `db` and `e2e` projects (Java, DynamoDB Local, `stripe-tests` context), plus lint, as separate jobs ([deploy.md](deploy.md)). Together the test jobs run every spec.

## Infrastructure

- Jest with `ts-jest`, Node environment, V8 coverage, 30 s default timeout. Three projects:
  - `unit`: specs that do not use DynamoDB and are not under `e2e/`. No global setup.
  - `e2e`: `e2e/` specs that are not `*.db.spec.ts` (portal, group-results exports). No global setup, so they do not need Java. Kept out of `unit` because the Stripe specs need a test key that the unit CI job does not have.
  - `db`: `*.db.spec.ts`. Global setup starts DynamoDB Local.
- `passWithNoTests` is on so a path that matches only one project (a single file, `test:db`) does not fail the others.
- `jest.env.ts` (`setupFiles`) sets test env vars for every project. It runs in the test worker; `globalSetup` does not, and the unit project never runs it.
- `jest.setup.ts` (db project global setup) starts DynamoDB Local on port 8000 (in-memory) and creates every table. Its table definitions duplicate `serverless.yml`: keep them in sync. `jest.teardown.ts` stops DynamoDB Local.
- DynamoDB Local needs Java; install it once with `npm run dynamodb:install`. It lacks some PartiQL features ([database.md](database.md)). `npm run test:unit` does not need either.

## Layout

- Unit tests sit next to the source as `*.spec.ts`.
- Specs that talk to DynamoDB Local are named `*.db.spec.ts` (models, handlers and services that use `docClient` / `testutils/db`, and forum e2e). A new one that keeps the plain `*.spec.ts` name runs in `unit` and fails when it cannot reach the database.
- E2E tests in a module's `e2e/` folder (`src/forum/e2e`, `src/portal/e2e`, `src/group-results-exports/e2e`) call `globalHandler` with built events. Forum e2e hit the database (`*.db.spec.ts`); portal and group-results exports do not.

## Test utilities (`src/testutils/`)

| File | Provides |
|------|----------|
| `token-generator.ts` | `initializeKeys` (test key pair, exposes the public PEM), `signTestJwt` for any payload, thread-token helpers (`generateToken`, `generateReadOnlyToken`, `generateWriteToken`, `generateOwnerToken`) |
| `portal-token-generator.ts` | `generatePortalToken` (same key pair) |
| `event-mocks.ts` | ALB, API Gateway, WS connect / disconnect / message, EventBridge event factories + `mockContext` |
| `mock-ws-client.ts` | `mockWebSocketClient()` / `mockWSClient` capturing pushes |
| `fixtures.ts` | forum builders and loaders (thread IDs, messages, subscriptions) |
| `db.ts` | `loadFixture`, `clearTable`, per-table dumps (`getAllForum`, `getAllStats`, …) |
| `mocks.ts` | `mockTokenData` (thread token) |

## Rules

- Add or update tests with every behaviour change; check the module's existing specs first.
- Mock external services (Stripe, S3, EventBridge, the WS client). **Mocks must match the calls the code actually makes**: same methods, same properties.
- E2E tests that need an external service skip gracefully when it isn't configured (e.g. no Stripe key or test product).
- Isolate tests: clear tables in `beforeEach`, initialise keys in `beforeAll`.
