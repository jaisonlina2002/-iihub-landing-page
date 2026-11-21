import { displayLocation } from './location';
import { personaLine, type PersonaProfile } from './persona';

const profile = (over: Partial<PersonaProfile>): PersonaProfile => ({
  personas: [],
  education: [{ institution: 'Bishop Heber College', current: true }],
  experience: [{ organisation: 'Infosys', jobTitle: 'Senior Engineer', current: true }],
  ...over,
});

describe('personaLine: the card line follows the primary (first) persona', () => {
  it.each([
    [['student'], 'Studying at Bishop Heber College'],
    [['employee'], 'Working at Infosys'],
    [['researcher'], 'Researching at Infosys'],
    [['mentor'], 'Mentor · Senior Engineer at Infosys'],
    [['freelancer'], 'Freelancer · Senior Engineer'],
    // The first persona decides, whatever else was picked.
    [['employee', 'student'], 'Working at Infosys'],
    [['Student'], 'Studying at Bishop Heber College'],
  ])('%j → %s', (personas, line) => {
    expect(personaLine(profile({ personas }))).toBe(line);
  });

  it('prefers the entry marked current over older ones', () => {
    expect(
      personaLine(
        profile({
          personas: ['employee'],
          experience: [
            { organisation: 'TCS', current: false },
            { organisation: 'Zoho', current: true },
          ],
        }),
      ),
    ).toBe('Working at Zoho');
  });

  it('falls back sensibly when the persona has nothing to say it with', () => {
    expect(personaLine(profile({ personas: ['student'], education: [] }))).toBeNull();
    expect(personaLine(profile({ personas: ['employee'], experience: [{ organisation: '  ' }] }))).toBeNull();
    expect(personaLine(profile({ personas: ['researcher'], experience: [] }))).toBe('Researching at Bishop Heber College');
    expect(personaLine(profile({ personas: ['freelancer'], experience: [] }))).toBe('Open to freelance work');
  });

  it('without a persona: the current job, else the college', () => {
    expect(personaLine(profile({}))).toBe('Working at Infosys');
    expect(personaLine(profile({ experience: [] }))).toBe('Studying at Bishop Heber College');
    expect(personaLine(profile({ experience: [], education: [{ institution: 'NIT Trichy', current: false }] }))).toBe('Studied at NIT Trichy');
    expect(personaLine(profile({ experience: [], education: [] }))).toBeNull();
  });
});

describe('displayLocation: the place only', () => {
  it.each([
    ['Chennai, India | Email: aakashseralathan28@gmail.com', 'Chennai, India'],
    ['Trichy,TamilNadu', 'Trichy, TamilNadu'],
    ['Coimbatore | +91 98765 43210 | asha@example.com', 'Coimbatore'],
    ['Phone: 9876543210', ''],
    ['Bengaluru, Karnataka', 'Bengaluru, Karnataka'],
    ['', ''],
  ])('%j → %j', (raw, place) => {
    expect(displayLocation(raw)).toBe(place);
  });
});
