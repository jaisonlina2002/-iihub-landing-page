import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The post-opened-as-a-popup (PostModal) is DELETED, not merely unrendered:
 * the feed reads posts in place, and every merge that kept the other side's
 * feed page has brought the popup straight back - upstream's feed page still
 * renders <PostModal>, so "keep both sides" quietly resurrects it.
 *
 * This audit walks the source tree and fails the moment anything names
 * PostModal again, so the build goes red in the merge instead of the popup
 * reappearing in front of people. Test files are exempt: they are allowed to
 * name the popup while documenting that it must stay gone (the component and
 * any real usage are what must not return, and both live in source files).
 * Restoring the popup therefore has to be a deliberate change: update this
 * test in the same commit, and say why.
 */
describe('the post popup stays gone', () => {
  const SRC = path.join(__dirname, '..', '..');

  const sourceFiles = (dir: string): string[] => {
    const files: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) files.push(...sourceFiles(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
    return files;
  };

  it('has no source file under src that names PostModal', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => readFileSync(file, 'utf8').includes('PostModal'));
    expect(offenders).toEqual([]);
  });
});
