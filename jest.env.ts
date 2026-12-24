// Runs in the test worker before each spec (setupFiles). Jest's globalSetup
// cannot do this: it executes in another process, and only the db project runs it.
process.env.TABLE_FORUM = 'alg-sls-test-forum';
process.env.TABLE_NOTIFICATIONS = 'alg-sls-test-notifications';
process.env.TABLE_ITEMS_UNLOCKED_DEDUPE = 'alg-sls-test-items-unlocked-dedupe';
process.env.TABLE_CONNECTIONS = 'alg-sls-test-connections';
process.env.TABLE_STATS = 'alg-sls-test-stats';
process.env.TABLE_ACTIVE_USERS = 'alg-sls-test-active-users';
process.env.TABLE_USER_TASK_ACTIVITIES = 'alg-sls-test-user-task-activities';
process.env.TABLE_USER_TASK_STATS = 'alg-sls-test-user-task-stats';
process.env.STAGE = 'test';
process.env.APIGW_ENDPOINT = 'http://localhost:3001';
process.env.BACKEND_PUBLIC_KEY = ''; // Will be set by token generator in tests
process.env.API_BASE = 'sls';
process.env.EVENT_BUS_NAME = 'algorea';
process.env.EXPORTS_BUCKET = 'test-exports-bucket';
process.env.EXPORTS_PREFIX = 'temp-files/signed-url-access/group-results-exports/test';
