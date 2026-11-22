// Jest config for frontend.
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
  // frontend/shared holds code (and its tests) used by web and, later, mobile.
  roots: ['<rootDir>', '<rootDir>/../shared'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/../shared/$1',
  },
  // Coverage is not gated for the frontend yet; enable it locally with
  // `npm run test -- --coverage`.
};

module.exports = createJestConfig(customJestConfig);
