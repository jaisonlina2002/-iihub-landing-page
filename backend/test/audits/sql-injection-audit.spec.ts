import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * SQL-injection audit (architectural test, the shape of auth.route-audit).
 *
 * Prisma parameterises every standard query, but it also hands out escape
 * hatches - $queryRawUnsafe and $executeRawUnsafe - that accept any string,
 * including one built from user input. Those are banned outright: a constant
 * string goes through the tagged-template variants, which parameterise by
 * construction. If a future model genuinely needs dynamic SQL (identifiers
 * cannot be parameterised), the ban must be consciously lifted here with a
 * written reason, not smuggled past this audit.
 */

// The backend source: every service (apps/) and shared library (libs/).
const SOURCE_DIRS = ['apps', 'libs'].map((dir) => path.resolve(process.cwd(), dir));

function collectSourceFiles(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    // libs/database/generated is Prisma's emitted client code - third-party output,
    // not code anyone on the team writes, so it is out of the audit's scope.
    if (entry.isDirectory()) {
      if (entry.name !== 'generated') collectSourceFiles(full, files);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') && !entry.name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('SQL-injection audit', () => {
  const sources = SOURCE_DIRS.flatMap((dir) => collectSourceFiles(dir));

  it('scans the whole service', () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it('bans $queryRawUnsafe and $executeRawUnsafe in production code', () => {
    const offenders = sources.filter((file) => {
      // Comment lines are noise here: a comment that mentions the banned name
      // is documentation, not usage. Only code lines are judged.
      const code = fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n');
      return /\$queryRawUnsafe|\$executeRawUnsafe/.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it('bans string-concatenated SQL fragments on raw-query usage lines', () => {
    // $queryRaw and $executeRaw with a tagged template are fine: values are
    // parameterised. What is banned is SQL built with `+` on the same line
    // that fires the raw query - comment text elsewhere cannot mask it.
    const offenders = sources.filter((file) => {
      const text = fs.readFileSync(file, 'utf8');
      for (const line of text.split('\n')) {
        if (!/\$queryRaw|\$executeRaw/.test(line)) continue;
        if (/['"`]\s*\+\s*\w/.test(line)) return true;
      }
      return false;
    });
    expect(offenders).toEqual([]);
  });
});
