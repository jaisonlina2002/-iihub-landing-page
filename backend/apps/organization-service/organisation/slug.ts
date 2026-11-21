import { randomBytes } from 'node:crypto';

/** The longest base we keep, so a long legal name still makes a readable link. */
const MAX_BASE_LENGTH = 60;

/**
 * "Acme Labs Pvt. Ltd." -> "acme-labs-pvt-ltd". Letters and digits only, words
 * joined by single hyphens. A name with nothing usable (for example only
 * symbols) becomes "page".
 */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_BASE_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'page';
}

/**
 * The first free slug for a name: "acme-labs", then "acme-labs-2", "-3"...
 * After a few tries it adds random characters, so a busy name never loops.
 * `taken` answers whether a slug already exists in the table being written.
 */
export async function uniqueSlug(
  name: string,
  taken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(name);
  if (!(await taken(base))) return base;

  for (let n = 2; n <= 20; n += 1) {
    const candidate = `${base}-${n}`;
    if (!(await taken(candidate))) return candidate;
  }
  return `${base}-${randomBytes(3).toString('hex')}`;
}
