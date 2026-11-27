import type { Config } from 'jest';
import { pathsToModuleNameMapper } from 'ts-jest';
import ts from 'typescript';

// Path aliases (e.g. the ones added by `nest g library`) live in tsconfig.json,
// so they are read from there instead of being duplicated here.
const { config: tsconfig } = ts.readConfigFile(
  './tsconfig.json',
  ts.sys.readFile,
);
const paths = tsconfig?.compilerOptions?.paths ?? {};

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  // NestJS 12 ships ESM-only packages ("type": "module") that use
  // import.meta - they cannot be compiled to CommonJS. Run the suite as
  // native ESM instead: Jest loads them through vm.SourceTextModule, which
  // works on Node 20 when --experimental-vm-modules is set (the test
  // scripts in package.json pass that flag).
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    '^.+\\.(t|j)s$': ['ts-jest', { useESM: true, tsconfig: { module: 'esnext' } }],
  },
  moduleNameMapper: {
    // Force a single CJS instance of graphql across ESM (VM modules) and CJS
    // dependencies (@nestjs/graphql, @apollo/server, graphql-depth-limit).
    '^graphql$': '<rootDir>/node_modules/graphql/index.js',
    ...pathsToModuleNameMapper(paths, { prefix: '<rootDir>/' }),
  },
  collectCoverageFrom: [
    'apps/**/*.(t|j)s',
    'libs/**/*.(t|j)s',
    // Generated Prisma client - not our code, and it swamps the report.
    '!libs/database/generated/**',
  ],
  coverageDirectory: './coverage',
  // The M2 coverage gate reads coverage/coverage-summary.json, which only
  // exists when json-summary is one of the reporters - name them explicitly
  // instead of relying on the jest-version default.
  coverageReporters: ['clover', 'json', 'json-summary', 'lcov', 'text'],
  // Runs before every test file: tests must never point at the dev database
  // (they TRUNCATE audit_log and leave fixture rows behind). Locally this
  // redirects DATABASE_URL to iihub_test; CI already exports an isolated
  // throwaway URL and is left untouched.
  setupFiles: ['<rootDir>/test/support/test-db-env.ts'],
  testEnvironment: 'node',
  // C.1: per-worker databases (iihub_test_<worker>) created + migrated once
  // per run, so parallel suites never pollute each other's rows. CI is
  // untouched: it uses a single shared throwaway database.
  globalSetup: '<rootDir>/test/support/jest-global-setup.ts',
  globalTeardown: '<rootDir>/test/support/jest-global-teardown.ts',
  // Jest defaults to cores-1 workers, which on a many-core dev machine
  // saturates the DB connections and trips the 5s timeout (CI's 2-core runner
  // uses 1 worker, so it never saw this). Two workers keep the suites honest
  // without starving the database.
  // Override per machine: JEST_WORKERS=4 npx jest (more than 8 is clamped below).
  maxWorkers: Math.min(8, Math.max(1, Number(process.env.JEST_WORKERS) || 2)),
  // DB-backed tests exceed 5s under load; keep room for parallel contention
  // while still failing fast on a genuine hang.
  testTimeout: 15_000,
  // A worker that holds more than this after a test file is replaced by a
  // fresh one. Native memory (the image tests decode a 48-megapixel image
  // through sharp/libvips) otherwise stays with the worker and the next
  // suite on it can run out of memory on CI's small runner.
  workerIdleMemoryLimit: '768MB',
};

export default config;
