import { autofillFromText, parseDate, parseNumber, patentStatusIn, type AutofillField } from './autofill';
import { companyIn, emailsIn, phonesIn, roleTitleIn, sanitizeExtractedText, skillsIn, synonymsFor } from './fields';

const opt = (...values: string[]) => values.map((v) => ({ value: v, label: v }));

const INTERNSHIP: AutofillField[] = [
  { key: 'company', label: 'Company', kind: 'text' },
  { key: 'duration', label: 'Duration', kind: 'text' },
  { key: 'stipend', label: 'Monthly stipend', kind: 'number' },
  { key: 'workMode', label: 'Work mode', kind: 'select', options: opt('On-site', 'Remote', 'Hybrid') },
  { key: 'location', label: 'Location', kind: 'text' },
  { key: 'skills', label: 'Skills', kind: 'textarea' },
  { key: 'applyBy', label: 'Apply by', kind: 'date' },
  { key: 'applyLink', label: 'Application link', kind: 'url' },
];

const HACKATHON: AutofillField[] = [
  { key: 'organiser', label: 'Organiser', kind: 'text' },
  { key: 'mode', label: 'Mode', kind: 'choice', options: [
    { value: 'online', label: 'Online' }, { value: 'offline', label: 'Offline' }, { value: 'hybrid', label: 'Hybrid' },
  ] },
  { key: 'prize', label: 'Prize pool', kind: 'number' },
  { key: 'startDate', label: 'Start date', kind: 'date' },
  { key: 'teamSize', label: 'Team size', kind: 'text' },
  { key: 'venue', label: 'Venue', kind: 'text' },
  { key: 'registerBy', label: 'Register by', kind: 'date' },
  { key: 'registerLink', label: 'Registration link', kind: 'url' },
];

const PROJECT: AutofillField[] = [
  { key: 'institution', label: 'Institution', kind: 'text' },
  { key: 'domain', label: 'Domain / field', kind: 'text' },
  { key: 'mentor', label: 'Mentor', kind: 'text' },
  { key: 'teamMembers', label: 'Team members', kind: 'text' },
  { key: 'projectStatus', label: 'Project status', kind: 'select', options: opt('Idea', 'Prototype', 'Completed') },
];

describe('autofillFromText: internship brief (DOCX-style text)', () => {
  const brief = [
    'Embedded Systems Intern',
    'Company: Example Labs Pvt Ltd',
    'Location — Bengaluru',
    'Mode of work: Work from home',
    'Duration: 6 months',
    'Stipend: ₹35,000 per month',
    'Skills required: C, STM32, Git',
    'Last date to apply: 15th January 2027',
    'Apply at https://example.test/careers/intern-42.',
    'Key Responsibilities',
    '• Write and test firmware for STM32 boards',
    '• Document test results for each release',
  ].join('\n');

  it('fills each field from its label or a synonym, converted to the field’s kind', () => {
    const out = autofillFromText(brief, 'internship_opening', INTERNSHIP);
    expect(out.title).toBe('Embedded Systems Intern');
    expect(out.fields).toEqual({
      company: 'Example Labs Pvt Ltd',
      location: 'Bengaluru',
      workMode: 'Remote', // "work from home" → the Remote option
      duration: '6 months',
      stipend: '35000',
      skills: 'C, STM32, Git',
      applyBy: '2027-01-15',
      applyLink: 'https://example.test/careers/intern-42',
    });
    expect(out.body).toBe(
      [
        '🚀 Embedded Systems Intern',
        '',
        '🎯 Key Responsibilities:',
        '• Write and test firmware for STM32 boards',
        '• Document test results for each release',
        '',
        '📍 Contact / Apply:',
        '• Apply: https://example.test/careers/intern-42',
      ].join('\n'),
    );
  });
});

describe('autofillFromText: hackathon flyer (OCR-style text)', () => {
  const flyer = [
    'AgriTech Hackathon 2027',
    'Organised by: Demo Institute of Technology',
    'Hybrid event',
    'Mode',
    'Hybrid',
    'Prize Pool',
    '₹5 Lakh',
    'Team size: 2 - 4',
    'Venue: Main Auditorium, Chennai',
    'Event date: Jan 20, 2027',
    'Registration deadline: 10/01/2027',
    'Register here: hack.example.test/register',
    'Tags: agritech, iot, water',
  ].join('\n');

  it('reads label-above-value flyers, lakh amounts, both date styles and only offered options', () => {
    const out = autofillFromText(flyer, 'hackathon', HACKATHON);
    expect(out.title).toBe('AgriTech Hackathon 2027');
    expect(out.fields.organiser).toBe('Demo Institute of Technology');
    expect(out.fields.mode).toBe('hybrid');
    expect(out.fields.prize).toBe('500000');
    expect(out.fields.teamSize).toBe('2 - 4');
    expect(out.fields.venue).toBe('Main Auditorium, Chennai');
    expect(out.fields.startDate).toBe('2027-01-20');
    expect(out.fields.registerBy).toBe('2027-01-10');
    expect(out.tags).toEqual(['agritech', 'iot', 'water']);
  });
});

describe('autofillFromText: project report (PDF-style text)', () => {
  const report = [
    'Low-cost Soil Moisture Sensing for Small Farms',
    'Institution: Demo Institute of Technology',
    'Faculty mentor: Dr. K. Example',
    'Team: Student One (ECE), Student Two',
    'Status: Prototype',
    'Keywords: IoT; LoRaWAN; Agriculture',
    'Abstract',
    'We present a low-cost soil moisture network. It reports every ten minutes.',
    'Methodology',
    'Capacitive probes are read by an ESP32 node.',
    'Code: https://github.com/example/soil-sensor and docs at https://drive.google.com/drive/folders/abc123',
    'Demo video: https://youtu.be/dQw4w9WgXcQ',
    'Full report: https://example.test/files/soil-report.pdf',
    'A provisional patent application has been filed.',
  ].join('\n');

  it('fills the project fields, hub links, patent status, tags and a sectioned description', () => {
    const out = autofillFromText(report, 'ug_stem_project', PROJECT);
    expect(out.title).toBe('Low-cost Soil Moisture Sensing for Small Farms');
    expect(out.fields).toEqual({
      institution: 'Demo Institute of Technology',
      mentor: 'Dr. K. Example',
      teamMembers: 'Student One (ECE), Student Two',
      projectStatus: 'Prototype',
    });
    expect(out.hub).toEqual({
      githubRepoUrl: 'https://github.com/example/soil-sensor',
      googleDriveUrl: 'https://drive.google.com/drive/folders/abc123',
      demoVideoUrl: 'https://youtu.be/dQw4w9WgXcQ',
      documentPdfUrl: 'https://example.test/files/soil-report.pdf',
      patentStatus: 'READY_FOR_PATENT',
    });
    expect(out.tags).toEqual(['iot', 'lorawan', 'agriculture']);
    expect(out.body).toBe(
      [
        '🚀 Low-cost Soil Moisture Sensing for Small Farms',
        '',
        '🎯 Abstract:',
        '• We present a low-cost soil moisture network. It reports every ten minutes.',
        '',
        '💡 Methodology:',
        '• Capacitive probes are read by an ESP32 node.',
        '• Code: https://github.com/example/soil-sensor and docs at https://drive.google.com/drive/folders/abc123',
        '• Demo video: https://youtu.be/dQw4w9WgXcQ',
        '• Full report: https://example.test/files/soil-report.pdf',
        '• A provisional patent application has been filed.',
      ].join('\n'),
    );
  });
});

describe('autofillFromText: never invents', () => {
  it('leaves a select empty when the document names no offered option', () => {
    const out = autofillFromText('Work mode: Flexible\nCompany: Acme', 'job_opening', INTERNSHIP);
    expect(out.fields.workMode).toBeUndefined();
    expect(out.fields.company).toBe('Acme');
  });

  it('leaves number, date and url fields empty when the value is not one', () => {
    const out = autofillFromText(
      'Stipend: to be discussed\nApply by: soon\nApplication link: email us',
      'internship_opening',
      INTERNSHIP,
    );
    expect(out.fields).toEqual({});
  });

  it('returns an empty result for an empty document', () => {
    expect(autofillFromText('', 'hackathon', HACKATHON)).toEqual({ tags: [], fields: {}, hub: {} });
  });

  it('does not take a field from a longer, different label', () => {
    // "Team size" must not fill "Team members".
    const out = autofillFromText('Team size: 4', 'ug_stem_project', PROJECT);
    expect(out.fields.teamMembers).toBeUndefined();
  });
});

describe('value parsers', () => {
  it('parses amounts', () => {
    expect(parseNumber('₹35,000/month')).toBe('35000');
    expect(parseNumber('Rs 5,00,000')).toBe('500000');
    expect(parseNumber('2.5 lakh')).toBe('250000');
    expect(parseNumber('35k')).toBe('35000');
    expect(parseNumber('1 crore')).toBe('10000000');
    expect(parseNumber('unpaid')).toBeUndefined();
  });

  it('parses dates in the common Indian and English forms, rejecting impossible ones', () => {
    expect(parseDate('2027-01-10')).toBe('2027-01-10');
    expect(parseDate('10 January 2027')).toBe('2027-01-10');
    expect(parseDate('10th Jan, 2027')).toBe('2027-01-10');
    expect(parseDate('January 10, 2027')).toBe('2027-01-10');
    expect(parseDate('10/01/2027')).toBe('2027-01-10');
    expect(parseDate('31/02/2027')).toBeUndefined();
    expect(parseDate('next week')).toBeUndefined();
  });

  it('reads the patent status, with an explicit "not patented" winning', () => {
    expect(patentStatusIn('Patent granted in 2025 (Patent No. 123456).')).toBe('PATENTED');
    expect(patentStatusIn('Patent pending.')).toBe('READY_FOR_PATENT');
    expect(patentStatusIn('This work is not patented.')).toBe('NONE');
    expect(patentStatusIn('An open-source sensor.')).toBeUndefined();
  });
});

describe('per-type dynamic mapping (all 15 post types)', () => {
  const JOB: AutofillField[] = [
    { key: 'company', label: 'Company', kind: 'text' },
    { key: 'department', label: 'Department / team', kind: 'text' },
    { key: 'experience', label: 'Experience', kind: 'select', options: opt('Fresher (0–1 year)', '1–3 years', '3–5 years', '5+ years') },
    { key: 'employment', label: 'Employment type', kind: 'select', options: opt('Full-time', 'Part-time', 'Contract') },
    { key: 'workMode', label: 'Work mode', kind: 'select', options: opt('On-site', 'Remote', 'Hybrid') },
    { key: 'salary', label: 'Salary range per year', kind: 'text' },
    { key: 'location', label: 'Location', kind: 'text' },
    { key: 'applyBy', label: 'Apply by', kind: 'date' },
    { key: 'applyLink', label: 'Application link', kind: 'url' },
  ];

  it("maps a job flyer's own words (companyName, employmentType, salaryRange…) onto the job fields", () => {
    const flyer = [
      'Junior Robotics Engineer',
      'Company Name: Acme Robotics',
      'Department / team: Hardware',
      'Experience: 1–3 years',
      'Employment type: Full-time',
      'Work mode: Hybrid',
      'Salary range: ₹8,00,000 per annum CTC',
      'Location: Hyderabad',
      'Apply by: 10 January 2027',
      'Application link: https://acme.test/jobs/42',
    ].join('\n');
    const out = autofillFromText(flyer, 'job_opening', JOB);
    expect(out.fields).toEqual({
      company: 'Acme Robotics',
      department: 'Hardware',
      experience: '1–3 years',
      employment: 'Full-time',
      workMode: 'Hybrid',
      salary: '₹8,00,000 per annum CTC',
      location: 'Hyderabad',
      applyBy: '2027-01-10',
      applyLink: 'https://acme.test/jobs/42',
    });
  });

  it('maps internship wording (organisation, stipend, last date) onto the internship fields', () => {
    const brief = [
      'EV Battery Management Intern',
      'Host organisation: Voltic Labs',
      'Duration: 3 months',
      'Stipend: ₹45,000 per month',
      'Work mode: Remote',
      'Skills required: BMS, CAN bus',
      'Last date to apply: 5th March 2027',
      'Where to apply: https://voltic.test/interns/7',
    ].join('\n');
    const fields: AutofillField[] = [
      { key: 'company', label: 'Company', kind: 'text' },
      { key: 'duration', label: 'Duration', kind: 'text' },
      { key: 'stipend', label: 'Monthly stipend', kind: 'number' },
      { key: 'workMode', label: 'Work mode', kind: 'select', options: opt('On-site', 'Remote', 'Hybrid') },
      { key: 'skills', label: 'Required skills', kind: 'text' },
      { key: 'applyBy', label: 'Apply by', kind: 'date' },
      { key: 'applyLink', label: 'Application link', kind: 'url' },
    ];
    const out = autofillFromText(brief, 'internship_opening', fields);
    expect(out.fields).toEqual({
      company: 'Voltic Labs',
      duration: '3 months',
      stipend: '45000',
      workMode: 'Remote',
      skills: 'BMS, CAN bus',
      applyBy: '2027-03-05',
      applyLink: 'https://voltic.test/interns/7',
    });
  });

  it('offers the extra labels only for the type they belong to', () => {
    expect(synonymsFor('job_opening', 'salary')).toContain('salaryRange');
    expect(synonymsFor('internship_opening', 'company')).toContain('organisation');
    expect(synonymsFor('ug_stem_project', 'mentor')).toContain('faculty mentor');
    expect(synonymsFor('hackathon', 'prize')).toContain('prize pool');
    expect(synonymsFor('job_opening', 'no-such-key')).toEqual([]);
    expect(synonymsFor('no-such-type', 'company')).toEqual([]);
  });

  it('leaves a field empty when the document does not carry it', () => {
    const out = autofillFromText('Company Name: Acme Robotics', 'job_opening', JOB);
    expect(out.fields.company).toBe('Acme Robotics');
    expect(out.fields.department).toBeUndefined();
    expect(out.fields.salary).toBeUndefined();
    expect(out.fields.applyLink).toBeUndefined();
  });
});

describe('text hygiene: OCR rubble out', () => {
  it('drops glyph-soup lines, page furniture and poster rubble; keeps clean lines and values', () => {
    const dirty = [
      'Clean title line',
      '(a2 "= :: Ld ZHUB PS nic',
      '. FTE p ie \\E i. os . \\ Fa adh i HE J+ ny +. DEVELOPMENT',
      '[ Bal 8% ns hiss Cw Grint -',
      '|||',
      'Company: Acme',
      'Company: Acme',
      'Salary range: ₹8,00,000 per annum CTC',
      'page 3 of 12',
      'L d Z H U B p s',
      'Keep this line',
    ].join('\n');
    expect(sanitizeExtractedText(dirty)).toBe(
      ['Clean title line', 'Company: Acme', 'Salary range: ₹8,00,000 per annum CTC', 'Keep this line'].join('\n'),
    );
  });

  it('strips dangling backslashes and math operators but keeps C++', () => {
    expect(sanitizeExtractedText('Skills: C++ and \\E stray + marks +')).toBe('Skills: C++ and E stray marks');
  });

  it('expands broken ligatures and normalises quotes and spacing', () => {
    expect(sanitizeExtractedText('A ﬁrst ﬂow oﬀer,  it\u2019s fine')).toBe(
      "A first flow offer, it's fine",
    );
  });

  it('never touches a line that carries a link', () => {
    const text = 'Docs: https://example.test/a::b and more';
    expect(sanitizeExtractedText(text)).toBe(text);
  });
});

describe('smart extractors', () => {
  it('finds the role headline, not label words, labelled lines or sentences', () => {
    expect(roleTitleIn('AI Development Internship')).toBe('AI Development Internship');
    expect(roleTitleIn('INTERNSHIP ROLE\nAI Development Internship')).toBe('AI Development Internship');
    expect(roleTitleIn('Job title: Senior Developer')).toBeUndefined();
    expect(roleTitleIn('We are hiring an intern for the summer.')).toBeUndefined();
  });

  it('reads the company from a brand anchor or an own-domain email', () => {
    expect(companyIn('Join IIHub today')).toBe('IIHub');
    expect(companyIn('Apply to hr@acme-robotics.com')).toBe('Acme Robotics');
    expect(companyIn('Write to lihub.marketing@gmail.com')).toBeUndefined();
  });

  it('extracts contact details and known skills in the order they appear', () => {
    expect(emailsIn('Mail lihub.marketing@gmail.com or hr@iihub.dev')).toEqual([
      'lihub.marketing@gmail.com',
      'hr@iihub.dev',
    ]);
    expect(phonesIn('WhatsApp: 90252 11603')).toEqual(['90252 11603']);
    expect(skillsIn('Work on AI document summarization, a chatbot and plagiarism checks')).toEqual([
      'AI',
      'Document Summarization',
      'Chatbot',
      'Plagiarism',
    ]);
  });
});

describe('autofillFromText: the I2HUB internship poster (154216.jpg)', () => {
  const poster = [
    'I2HUB',
    '. FTE p ie \\E i. os . \\ Fa adh i HE J+ ny +. DEVELOPMENT',
    'AI Development Internship',
    'INTERNSHIP ROLE',
    'Launch Your Career in AI!',
    'Key Development Activities',
    '• AI document categorization & relevance check',
    '• AI-driven description & category suggestions',
    '• AI document summarization for quick insights',
    '• AI abusive language detection',
    '• AI-powered chatbot for analytics queries',
    '• Plagiarism checker & identity verification',
    'Highlights',
    '• Hands-on training on real-world AI projects',
    '• Learn directly from industry experts',
    '• Recognized certificate & job placement assistance',
    '[ Bal 8% ns hiss Cw Grint -',
    'Contact',
    'WhatsApp: 90252 11603',
    'Email: lihub.marketing@gmail.com',
  ].join('\n');

  it('reads role, company, contact link and skills, and builds the sectioned description', () => {
    const out = autofillFromText(poster, 'internship_opening', INTERNSHIP);
    expect(out.title).toBe('AI Development Internship');
    expect(out.fields.company).toBe('I2HUB');
    expect(out.fields.applyLink).toBe('mailto:lihub.marketing@gmail.com');
    expect(out.fields.skills).toBe('AI, Document Summarization, Chatbot, Plagiarism');
    expect(out.fields.applyBy).toBeUndefined();
    expect(out.body).toBe(
      [
        '🚀 Launch Your Career in AI!',
        '',
        '🎯 Key Development Activities:',
        '• AI document categorization & relevance check',
        '• AI-driven description & category suggestions',
        '• AI document summarization for quick insights',
        '• AI abusive language detection',
        '• AI-powered chatbot for analytics queries',
        '• Plagiarism checker & identity verification',
        '',
        '💡 Highlights:',
        '• Hands-on training on real-world AI projects',
        '• Learn directly from industry experts',
        '• Recognized certificate & job placement assistance',
        '',
        '📍 Contact / Apply:',
        '• WhatsApp: 90252 11603',
        '• Email: lihub.marketing@gmail.com',
      ].join('\n'),
    );
    expect(out.body).not.toContain('FTE');
    expect(out.body).not.toContain('Grint');
  });
});
