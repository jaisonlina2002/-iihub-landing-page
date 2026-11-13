import { autofillFromText, type AutofillField } from './autofill';

const LOOKING: AutofillField = {
  key: 'lookingFor', label: 'Looking for', kind: 'select', multiple: true,
  options: ['Tech lead', 'Design lead', 'Operations lead', 'Domain mentor', 'Funding'].map((o) => ({ value: o, label: o })),
};
const APPLY: AutofillField = { key: 'applyLink', label: 'Application link or email', kind: 'url', acceptsEmail: true };
const LINK_ONLY: AutofillField = { key: 'applyLink', label: 'Application link', kind: 'url' };

describe('auto-fill for the new field options', () => {
  it('fills every offered "Looking for" option the document names', () => {
    const out = autofillFromText('Looking for: a tech lead and funding (seed)', 'startup_idea', [LOOKING]);
    expect(out.fields.lookingFor).toBe('Tech lead, Funding');
  });

  it('takes an email for "link or email", but not for link-only fields', () => {
    expect(autofillFromText('Apply: careers@acme.example', 'internship_opening', [APPLY]).fields.applyLink).toBe('careers@acme.example');
    expect(autofillFromText('Apply link: careers@acme.example', 'freelance_gig', [LINK_ONLY]).fields.applyLink).toBeUndefined();
  });
});
