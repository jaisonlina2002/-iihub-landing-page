"""Planner rules: fake changed-file lists -> expected plan. Standard library only.

Run one file at a time in CI:
  python3 -m unittest discover -s scripts -p 'test_ci_*.py' -v
"""
import importlib.util
import json
import os
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = importlib.util.spec_from_file_location('ci_plan', os.path.join(ROOT, 'scripts', 'ci-plan.py'))
ci_plan = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ci_plan)

MIGRATION = 'database/postgres/baseline/migrations/20261122100000_attachment_scan_queue/migration.sql'
SCHEMA = 'database/postgres/baseline/schema.prisma'


class PlanTests(unittest.TestCase):
    def decide(self, paths):
        return ci_plan.decide(set(paths), root=ROOT)

    def test_migration_only_gets_dbcheck(self):
        plan = self.decide([MIGRATION])
        self.assertEqual(plan['backend'], 'related')
        self.assertTrue(plan['dbcheck'])
        self.assertFalse(plan['coverage'])
        # post_attachments belongs to post-service (database/ownership.md).
        self.assertTrue(any(f.startswith('apps/post-service/') for f in plan['backend_files']))

    def test_index_names_are_not_tables(self):
        tables = ci_plan.tables_from([MIGRATION], root=ROOT)
        self.assertEqual(tables, {'post_attachments'})

    def test_code_and_migration_get_dbcheck_with_related_test(self):
        plan = self.decide([MIGRATION, 'backend/apps/post-service/post/attachments/attachment-scan.service.ts'])
        self.assertTrue(plan['dbcheck'])
        self.assertIn('apps/post-service/post/attachments/attachment-scan.service.ts', plan['backend_files'])

    def test_auth_spec_does_not_force_full(self):
        plan = self.decide(['backend/apps/identity-service/auth/auth.route-audit.spec.ts'])
        self.assertEqual(plan['backend'], 'related')
        self.assertFalse(plan['coverage'])

    def test_auth_code_gets_coverage_without_full(self):
        plan = self.decide(['backend/apps/identity-service/auth/auth.service.ts'])
        self.assertNotEqual(plan['backend'], 'full')
        self.assertTrue(plan['coverage'])

    def test_dependency_change_still_full(self):
        plan = self.decide(['backend/package.json'])
        self.assertEqual(plan['backend'], 'full')
        self.assertEqual(plan['frontend'], 'none')

    def test_ci_file_change_runs_every_step_once_not_full(self):
        for path in ('.github/workflows/ci.yml', 'scripts/ci-plan.py', 'scripts/ci-test-dbs.sh'):
            plan = self.decide([path])
            self.assertEqual(plan['backend'], 'related', path)
            self.assertEqual(plan['frontend'], 'related', path)
            self.assertEqual(plan['backend_files'], [], path)
            self.assertFalse(plan['gateway'], path)
            self.assertFalse(plan['container'], path)

    def test_ci_file_with_dependency_change_is_still_full(self):
        plan = self.decide(['.github/workflows/ci.yml', 'backend/package.json'])
        self.assertEqual(plan['backend'], 'full')
        self.assertTrue(plan['container'])

    def test_node_version_is_still_full(self):
        plan = self.decide(['.nvmrc'])
        self.assertEqual(plan['backend'], 'full')
        self.assertEqual(plan['frontend'], 'full')
        self.assertTrue(plan['gateway'])

    def test_root_dev_files_check_nothing(self):
        plan = self.decide(['package.json', 'package-lock.json'])
        self.assertEqual(plan['backend'], 'none')
        self.assertEqual(plan['frontend'], 'none')
        self.assertFalse(plan['gateway'])

    def test_root_compose_runs_gateway_only(self):
        plan = self.decide(['docker-compose.yml'])
        self.assertEqual(plan['backend'], 'none')
        self.assertEqual(plan['frontend'], 'none')
        self.assertTrue(plan['gateway'])

    def test_small_backend_change_skips_container_check(self):
        plan = self.decide(['backend/apps/post-service/post/attachments/attachment-scan.service.ts'])
        self.assertEqual(plan['backend'], 'related')
        self.assertFalse(plan['container'])

    def test_startup_wiring_or_dockerfile_runs_container_check(self):
        for path in ('backend/Dockerfile', 'backend/apps/platform/app.module.ts'):
            plan = self.decide([path])
            self.assertNotEqual(plan['backend'], 'full', path)
            self.assertTrue(plan['container'], path)

    def test_frontend_build_config_runs_no_tests(self):
        plan = self.decide(['frontend/web/tailwind.config.ts'])
        self.assertEqual(plan['frontend'], 'related')
        self.assertEqual(plan['frontend_files'], [])

    def test_frontend_full_is_not_downgraded_by_a_later_file(self):
        plan = self.decide(['frontend/web/package.json', 'frontend/web/src/app/feed/page.tsx'])
        self.assertEqual(plan['frontend'], 'full')

    def test_other_workflow_is_no_code(self):
        plan = self.decide(['.github/workflows/playwright-smoke.yml'])
        self.assertEqual(plan['backend'], 'none')
        self.assertEqual(plan['frontend'], 'none')
        self.assertFalse(plan['gateway'])

    def test_unknown_path_is_still_full(self):
        plan = self.decide(['some/new/folder/file.xyz'])
        self.assertEqual(plan['backend'], 'full')
        self.assertEqual(plan['frontend'], 'full')

    def test_schema_only_without_migration_stays_full(self):
        plan = self.decide([SCHEMA])
        self.assertEqual(plan['backend'], 'full')
        self.assertFalse(plan['dbcheck'])

    def test_best_candidate_picks_fewest_files_then_current_branch(self):
        candidates = [
            ('a' * 40, ['one', 'two'], 1),
            ('b' * 40, ['one'], 1),
            ('c' * 40, ['one'], 0),
            ('d' * 40, None, 0),
        ]
        self.assertEqual(ci_plan.best_candidate(candidates), 'c' * 40)
        self.assertIsNone(ci_plan.best_candidate([('d' * 40, None, 0)]))

    def test_manual_full_enables_dbcheck(self):
        with tempfile.TemporaryDirectory() as tmp:
            gh_out = os.path.join(tmp, 'github_output.txt')
            old_env = dict(ci_plan.ENV)
            try:
                ci_plan.ENV = {
                    **old_env,
                    'FULL': 'true',
                    'GITHUB_OUTPUT': gh_out,
                    'RUNNER_TEMP': tmp,
                }
                with self.assertRaises(SystemExit) as ctx:
                    ci_plan.main()
                self.assertEqual(ctx.exception.code, 0)
            finally:
                ci_plan.ENV = old_env
            with open(gh_out, encoding='utf-8') as f:
                output = f.read()
            self.assertIn('dbcheck=true', output)
            with open(os.path.join(tmp, 'ci-plan.json'), encoding='utf-8') as f:
                plan = json.load(f)
            self.assertTrue(plan['dbcheck'])
            self.assertEqual(plan['backend'], 'full')
            self.assertEqual(plan['frontend'], 'full')
            self.assertTrue(plan['gateway'])


if __name__ == '__main__':
    unittest.main()
