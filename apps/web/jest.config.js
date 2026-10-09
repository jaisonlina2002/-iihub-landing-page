// Jest config for apps/web.
// next/jest brings the Next.js preset: SWC transform, ESM support and the
// `@/*` path alias from tsconfig.json, so tests compile the same way the app does.
const nextJest = require('next/jest');

const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const customJestConfig = {
  // jsdom gives tests a browser-like DOM, which component tests need.
  testEnvironment: 'jest-environment-jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  // Coverage is not gated for the frontend yet; enable it locally with
  // `npm run test -- --coverage`.
};

module.exports = createJestConfig(customJestConfig);
