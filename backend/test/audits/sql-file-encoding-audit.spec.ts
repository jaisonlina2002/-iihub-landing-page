import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Every SQL file under database/ is UTF-8 without a byte-order mark.
 *
 * A byte-order mark (EF BB BF, which some Windows editors and PowerShell's
 * Set-Content / Out-File add) is read by Postgres as part of the first word:
 * `syntax error at or near "ALTER"` and the migration fails on deploy. Save
 * with UTF-8 *without* BOM.
 */
const DATABASE_DIR = path.resolve(process.cwd(), '..', 'database');

function sqlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sqlFiles(full));
    else if (entry.name.endsWith('.sql')) out.push(full);
  }
  return out;
}

describe('SQL file encoding', () => {
  const files = sqlFiles(DATABASE_DIR);
  const rel = (f: string) => path.relative(DATABASE_DIR, f).split(path.sep).join('/');

  it('finds the migrations', () => {
    expect(files.some((f) => rel(f).startsWith('postgres/baseline/migrations/'))).toBe(true);
  });

  it('has no byte-order mark at the start of any SQL file', () => {
    const withBom = files.filter((f) => {
      const head = fs.readFileSync(f).subarray(0, 3);
      return head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
    });
    expect(withBom.map(rel)).toEqual([]);
  });
});
