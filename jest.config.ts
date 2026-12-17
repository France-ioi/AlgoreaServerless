/*
 * `unit` and `e2e` do not start DynamoDB Local. Specs that talk to it are named
 * *.db.spec.ts and run in `db`, whose global setup boots the database.
 * `e2e` is separate from `unit` so `npm run test:unit` stays free of e2e specs:
 * the Stripe ones need a test key the unit CI job does not have.
 * Env vars are set in jest.env.ts for every project.
 */

const shared = {
  clearMocks: true,
  setupFiles: [ '<rootDir>/jest.env.ts' ],
  testEnvironment: 'jest-environment-node',
  testTimeout: 30000,
  transform: {
    // Jest keys transformers by regex source.
    // eslint-disable-next-line @typescript-eslint/naming-convention
    '.ts$': 'ts-jest',
  },
};

export default {
  // Jest is quicker with less workers … 🤷‍♂️
  maxWorkers: 1,
  coverageProvider: 'v8',
  // A path or --selectProjects often matches only one project.
  passWithNoTests: true,
  projects: [
    {
      ...shared,
      displayName: 'unit',
      testPathIgnorePatterns: [
        '/node_modules/',
        '/e2e/',
        '\\.db\\.spec\\.ts$',
      ],
    },
    {
      ...shared,
      displayName: 'e2e',
      testMatch: [ '**/e2e/**/*.spec.ts' ],
      testPathIgnorePatterns: [
        '/node_modules/',
        '\\.db\\.spec\\.ts$',
      ],
    },
    {
      ...shared,
      displayName: 'db',
      globalSetup: '<rootDir>/jest.setup.ts',
      globalTeardown: '<rootDir>/jest.teardown.ts',
      testMatch: [ '**/*.db.spec.ts' ],
    },
  ],
};
