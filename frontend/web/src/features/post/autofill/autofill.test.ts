
import { autofillFromText, type AutofillField } from './autofill';
import { fieldsForAutofill } from './fields';
import { TYPE_ORDER, schemaFor } from '@/features/post/post-schema';

const LOOKING: AutofillField = {
  key: 'lookingFor',
  label: 'Looking for',
  kind: 'select',
  multiple: true,
  options: ['Tech lead', 'Design lead', 'Operations lead', 'Domain mentor', 'Funding'].map((o) => ({
    value: o,
    label: o,
  })),
};

const APPLY: AutofillField = {
  key: 'applyLink',
  label: 'Application link or email',
  kind: 'url',
  acceptsEmail: true,
};

const LINK_ONLY: AutofillField = {
  key: 'applyLink',
  label: 'Application link',
  kind: 'url',
};

describe('auto-fill for the new field options', () => {
  it('fills every offered "Looking for" option the document names', () => {
    const out = autofillFromText(
      'Looking for: a tech lead and funding (seed)',
      'startup_idea',
      [LOOKING],
    );

    expect(out.fields.lookingFor).toBe('Tech lead, Funding');
  });

  it('takes an email for "link or email", but not for link-only fields', () => {
    expect(
      autofillFromText(
        'Apply: careers@acme.example',
        'internship_opening',
        [APPLY],
      ).fields.applyLink,
    ).toBe('careers@acme.example');

    expect(
      autofillFromText(
        'Apply link: careers@acme.example',
        'freelance_gig',
        [LINK_ONLY],
      ).fields.applyLink,
    ).toBeUndefined();
  });

  it.each([
    ['ug_stem_project', 'Faculty mentor', 'mentor'],
    ['pg_project', 'Thesis guide', 'guide'],
    ['thesis', 'Supervisor', 'supervisor'],
    ['research_paper', 'Co-authors', 'coauthors'],
  ])('adds a document-found %s person as an unlinked person entry', (typeId, label, key) => {
    const fields = fieldsForAutofill(typeId);
    const result = autofillFromText(`${label}: Dr. Rao`, typeId, fields);
    expect(result.fields[key]).toBeDefined();
    expect(JSON.parse(result.fields[key]!)).toEqual([{ name: 'Dr. Rao' }]);
  });
});

describe('autofill coverage for all post types', () => {
  it('provides autofill fields for all 16 post types', () => {
    expect(TYPE_ORDER).toHaveLength(16);

    for (const typeId of TYPE_ORDER) {
      const schema = schemaFor(typeId);
      const fields = fieldsForAutofill(typeId);

      expect(fields.length).toBe(schema.fields.length);
      expect(fields.length).toBeGreaterThan(0);

      for (const originalField of schema.fields) {
        expect(
          fields.some((field) => field.key === originalField.key),
        ).toBe(true);
      }
    }
  });

  it('uses the options defined by each post type schema', () => {
    for (const typeId of TYPE_ORDER) {
      const schema = schemaFor(typeId);
      const fields = fieldsForAutofill(typeId);

      for (const originalField of schema.fields) {
        const convertedField = fields.find(
          (field) => field.key === originalField.key,
        );

        expect(convertedField).toBeDefined();

        if (
          originalField.kind === 'select' ||
          originalField.kind === 'choice'
        ) {
          expect(convertedField?.options?.length).toBeGreaterThan(0);

          // Plain-string options and { value, label } options both convert to their values.
          expect(convertedField?.options?.map((option) => option.value)).toEqual(
            originalField.options?.map((option) =>
              typeof option === 'string' ? option : option.value,
            ),
          );
        }
      }
    }
  });
});
