import {
  bodyFieldFor,
  descriptionText,
  iconForType,
  typesForAccount,
  validateDraft,
  validatePublish,
} from './post-form';

const PROBLEM = 'Small farms lose a third of their produce before it reaches a buyer.';

describe('composer description rule', () => {
  it('accepts a type body field as the description when the shared box is empty', () => {
    const result = validateDraft({
      typeId: 'startup_idea',
      title: 'AgroSense',
      description: '',
      details: { problem: PROBLEM },
    });

    expect(result.first).toBeNull();
    expect(result.errors.description).toBeUndefined();
  });

  it('publishes a startup idea with its Problem statement and a title', () => {
    const result = validatePublish({
      typeId: 'startup_idea',
      title: 'AgroSense',
      description: '',
      details: { problem: PROBLEM },
    });

    expect(result.first).toBeNull();
  });

  it('still asks for text when neither the shared box nor the body field has any', () => {
    const result = validateDraft({
      typeId: 'startup_idea',
      title: 'AgroSense',
      description: '   ',
      details: { problem: '  ' },
    });

    expect(result.errors.description).toMatch(/at least 10 characters/);
    expect(result.first).toMatch(/at least 10 characters/);
  });

  it('still asks for more when the body field is shorter than the minimum', () => {
    const result = validateDraft({
      typeId: 'startup_idea',
      title: '',
      description: '',
      details: { problem: 'Too short' },
    });

    expect(result.errors.description).toMatch(/at least 10 characters/);
  });

  it('does not let an unrelated type field stand in for the description', () => {
    const result = validateDraft({
      typeId: 'ug_stem_project',
      title: '',
      description: '',
      details: { problem: PROBLEM },
    });

    expect(result.errors.description).toMatch(/at least 10 characters/);
  });

  it('prefers the shared Description when both are filled', () => {
    expect(
      descriptionText({
        typeId: 'startup_idea',
        title: '',
        description: 'The shared description wins.',
        details: { problem: PROBLEM },
      }),
    ).toBe('The shared description wins.');
  });

  it('uses the body field when the shared Description is too short', () => {
    expect(
      descriptionText({
        typeId: 'startup_idea',
        title: '',
        description: 'Too short',
        details: { problem: PROBLEM },
      }),
    ).toBe(PROBLEM);
  });

  it('names the type body field only where that field really is the post body', () => {
    expect(bodyFieldFor('startup_idea')).toBe('problem');
    expect(bodyFieldFor('freelance_gig')).toBe('scope');
    expect(bodyFieldFor('ug_stem_project')).toBeNull();
    expect(bodyFieldFor('problem_statement')).toBeNull();
  });
});

describe('typesForAccount', () => {
  const types = [{ id: 'hackathon' }, { id: 'announcement' }];
  it('keeps Announcement for an institution only', () => {
    expect(typesForAccount(types, 'institution').map((t) => t.id)).toEqual(['hackathon', 'announcement']);
    expect(typesForAccount(types, 'organization').map((t) => t.id)).toEqual(['hackathon']);
    expect(typesForAccount(types, 'individual').map((t) => t.id)).toEqual(['hackathon']);
  });
  it('draws it with the megaphone', () => {
    expect(iconForType('announcement')).toBe('megaphone');
  });
});
