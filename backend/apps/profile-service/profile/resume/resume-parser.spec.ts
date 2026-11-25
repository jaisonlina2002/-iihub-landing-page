import { describe, expect, it } from '@jest/globals';

import { parseResumeText, RESUME_LIMITS } from './resume-parser';

const FULL_RESUME = `
Priya Nair
Chennai, Tamil Nadu | priya.nair@example.in | +91 98765 43210
linkedin.com/in/priya-nair-dev | github.com/priyanair

SUMMARY
Robotics researcher building low-cost sensors for smart agriculture.
Mentors first-year engineers on embedded systems.

EDUCATION
M.Tech in Robotics, Indian Institute of Technology Madras
Aug 2022 - May 2024
CGPA: 9.1/10

B.Tech in Electronics and Communication - Anna University
2018 - 2022
CGPA: 8.4

Higher Secondary (HSC), Sri Ramakrishna Matriculation School
2016 - 2018
92%

WORK EXPERIENCE
Robotics Engineer at Acme Labs
Jun 2024 - Present
• Built a soil moisture sensing prototype.
• Led a team of three interns.

Research Intern | Globex Research
May 2021 - Aug 2021
• Worked on motor control firmware.

TECHNICAL SKILLS
Programming: Python, C++, Embedded C
Tools: ROS, Docker, Git
Machine Learning • Computer Vision

LANGUAGES
English (Fluent), Tamil - Native, Hindi (Basic)

PROJECTS
Smart irrigation controller
`;

describe('parseResumeText: a full resume', () => {
  const parsed = parseResumeText(FULL_RESUME);

  it('reads the identity lines', () => {
    expect(parsed.fullName).toBe('Priya Nair');
    expect(parsed.email).toBe('priya.nair@example.in');
    expect(parsed.location).toBe('Chennai, Tamil Nadu');
  });

  it('reads the links', () => {
    expect(parsed.linkedin).toBe('https://linkedin.com/in/priya-nair-dev');
    expect(parsed.portfolio).toBe('https://github.com/priyanair');
  });

  it('uses annotation links when text labels have no URLs', () => {
    const withAnnotation = parseResumeText(FULL_RESUME.replace('linkedin.com/in/priya-nair-dev | ', ''), {
      linkedin: 'https://www.linkedin.com/in/priya-nair-dev/',
      portfolio: 'https://github.com/priyanair',
    });
    expect(withAnnotation.linkedin).toBe('https://www.linkedin.com/in/priya-nair-dev/');
    expect(withAnnotation.portfolio).toBe('https://github.com/priyanair');
  });

  it('prefers text links and ignores unsafe annotation links', () => {
    const mixed = parseResumeText(FULL_RESUME, {
      linkedin: 'javascript:alert(1)',
      portfolio: 'file:///tmp/private',
    });
    expect(mixed.linkedin).toBe('https://linkedin.com/in/priya-nair-dev');
    expect(mixed.portfolio).toBe('https://github.com/priyanair');
  });

  it('reads the summary as the about text', () => {
    expect(parsed.about).toBe(
      'Robotics researcher building low-cost sensors for smart agriculture. Mentors first-year engineers on embedded systems.',
    );
  });

  it('reads every education entry, with level, dates and grade', () => {
    expect(parsed.education).toHaveLength(3);

    expect(parsed.education[0]).toMatchObject({
      institution: 'Indian Institute of Technology Madras',
      level: 'master',
      startYear: 2022,
      startMonth: 8,
      endYear: 2024,
      endMonth: 5,
      grade: '9.1 CGPA',
    });
    expect(parsed.education[0].degree).toMatch(/M\.?Tech/i);

    expect(parsed.education[1]).toMatchObject({
      institution: 'Anna University',
      level: 'bachelor',
      startYear: 2018,
      endYear: 2022,
      grade: '8.4 CGPA',
    });
    expect(parsed.education[1].startMonth).toBeUndefined();

    expect(parsed.education[2]).toMatchObject({
      level: 'higher_secondary',
      startYear: 2016,
      endYear: 2018,
      grade: '92%',
    });
    expect(parsed.education[2].institution).toMatch(/Ramakrishna/);
  });

  it('reads every work entry, with months and a current role', () => {
    expect(parsed.experience).toHaveLength(2);

    expect(parsed.experience[0]).toMatchObject({
      title: 'Robotics Engineer',
      organisation: 'Acme Labs',
      startYear: 2024,
      startMonth: 6,
    });
    expect(parsed.experience[0].endYear).toBeUndefined();
    expect(parsed.experience[0].endMonth).toBeUndefined();

    expect(parsed.experience[1]).toMatchObject({
      title: 'Research Intern',
      organisation: 'Globex Research',
      startYear: 2021,
      startMonth: 5,
      endYear: 2021,
      endMonth: 8,
    });
  });

  it('reads the skills, whatever the separator or label', () => {
    expect(parsed.skills).toEqual(
      expect.arrayContaining([
        'Python',
        'C++',
        'Embedded C',
        'ROS',
        'Docker',
        'Git',
        'Machine Learning',
        'Computer Vision',
      ]),
    );
    expect(parsed.skills).not.toContain('Programming');
    expect(parsed.skills).not.toContain('Tools');
  });

  it('reads the spoken languages and maps their levels', () => {
    expect(parsed.languages).toEqual([
      { name: 'English', level: 'Fluent' },
      { name: 'Tamil', level: 'Native' },
      { name: 'Hindi', level: 'Basic' },
    ]);
  });
});

describe('parseResumeText: PDF-style text with no blank lines', () => {
  const compact = `Arjun Kumar
Education
B.E. Computer Science, PSG College of Technology, 2017 - 2021, 8.7 CGPA
Experience
Software Engineer, Infosys, Jul 2021 - Dec 2023
Senior Software Engineer, Zoho, Jan 2024 - Present
Skills
Java, Spring Boot, SQL, AWS
`;
  const parsed = parseResumeText(compact);

  it('splits entries by their date range', () => {
    expect(parsed.education).toHaveLength(1);
    expect(parsed.education[0]).toMatchObject({
      level: 'bachelor',
      startYear: 2017,
      endYear: 2021,
      grade: '8.7 CGPA',
    });
    expect(parsed.education[0].institution).toMatch(/PSG College of Technology/);

    expect(parsed.experience).toHaveLength(2);
    expect(parsed.experience[0]).toMatchObject({
      title: 'Software Engineer',
      organisation: 'Infosys',
      startYear: 2021,
      startMonth: 7,
      endYear: 2023,
      endMonth: 12,
    });
    expect(parsed.experience[1]).toMatchObject({
      title: 'Senior Software Engineer',
      organisation: 'Zoho',
      startYear: 2024,
      startMonth: 1,
    });
    expect(parsed.experience[1].endYear).toBeUndefined();
  });

  it('still finds the skills', () => {
    expect(parsed.skills).toEqual(['Java', 'Spring Boot', 'SQL', 'AWS']);
  });
});

describe('parseResumeText: skills headings used outside software', () => {
  it('reads a mechanical resume with software and lab equipment sections', () => {
    const parsed = parseResumeText(`Arun Kumar
Mechanical Engineer
SOFTWARE
SolidWorks, ANSYS, AutoCAD
LAB EQUIPMENT
Universal Testing Machine, CNC Lathe, Tensile Tester
PROGRAMMING LANGUAGES
MATLAB, Python
`);

    expect(parsed.skills).toEqual(
      expect.arrayContaining([
        'SolidWorks',
        'ANSYS',
        'AutoCAD',
        'Universal Testing Machine',
        'CNC Lathe',
        'MATLAB',
        'Python',
      ]),
    );
  });

  it('reads a chemical resume with competencies and instruments', () => {
    const parsed = parseResumeText(`Meera Shah
Process Engineer
TECHNICAL COMPETENCIES
Process Simulation, Aspen HYSYS, HAZOP
INSTRUMENTS
GC-MS, HPLC, FTIR
`);

    expect(parsed.skills).toEqual(
      expect.arrayContaining([
        'Process Simulation',
        'Aspen HYSYS',
        'HAZOP',
        'GC-MS',
        'HPLC',
        'FTIR',
      ]),
    );
  });

  it('keeps a programming languages list apart from spoken languages', () => {
    const parsed = parseResumeText(`PROGRAMMING LANGUAGES
Java, Python
LANGUAGES
English (Fluent), Tamil (Native)
`);

    expect(parsed.skills).toEqual(['Java', 'Python']);
    expect(parsed.languages.map((language) => language.name)).toEqual([
      'English',
      'Tamil',
    ]);
  });
});

describe('parseResumeText: a numbered Indian engineering resume', () => {
  const CV = `ASHOK REDDY
ashok@example.in | +91 90000 00000

CAREER OBJECTIVE
Instrumentation engineer with plant maintenance experience.

ACADEMIC DETAILS:
1. B.E in Electronics and Instrumentation Engineering, Anna University, 2011 - 2015, 65%
2. Higher Secondary, Sri Ramakrishna Matriculation School, 2009 - 2011, 80%

Basic knowledge in MS EXCEL, MS WORD. TECHNICAL AND SOFTWARE SKILLS:
MS Office, C, C++, MATLAB

WORK EXPERIENCE & INTERNSHIPS:
1. Worked at B.S. VENKATADRI INSTRUMENTS, Hyderabad as Service Engineer from 2015 to 2017.
2. Worked at Precision Controls, Chennai as Instrumentation Engineer from 2017 to 2019.
`;
  const parsed = parseResumeText(CV);

  it('keeps every school and degree entry apart, including numbered entries', () => {
    expect(parsed.education).toHaveLength(2);
    expect(parsed.education.map((entry) => entry.institution)).toEqual([
      'Anna University',
      'Sri Ramakrishna Matriculation School',
    ]);
    expect(parsed.education.map((entry) => entry.level)).toEqual([
      'bachelor',
      'higher_secondary',
    ]);
    expect(parsed.education[0]).toMatchObject({ startYear: 2011, endYear: 2015, grade: '65%' });
    expect(parsed.education[1]).toMatchObject({ startYear: 2009, endYear: 2011, grade: '80%' });
  });

  it('never lets skills or work lines become education entries', () => {
    const text = JSON.stringify(parsed.education);
    expect(text).not.toMatch(/basic knowledge/i);
    expect(text).not.toMatch(/worked/i);
    expect(text).not.toMatch(/technical and software skills/i);
  });

  it('reads the compound skills heading, even when it is glued to the line before', () => {
    expect(parsed.skills).toEqual(
      expect.arrayContaining(['MS Office', 'C', 'C++', 'MATLAB']),
    );
  });

  it('reads numbered "Worked at ... as ..." experience lines', () => {
    expect(parsed.experience).toHaveLength(2);
    expect(parsed.experience[0]).toMatchObject({
      title: 'Service Engineer',
      organisation: 'B.S. VENKATADRI INSTRUMENTS',
      startYear: 2015,
      endYear: 2017,
    });
    expect(parsed.experience[1]).toMatchObject({
      title: 'Instrumentation Engineer',
      organisation: 'Precision Controls',
      startYear: 2017,
      endYear: 2019,
    });
  });

  it('keeps the objective as a short about text', () => {
    expect(parsed.about).toBe('Instrumentation engineer with plant maintenance experience.');
  });
});

describe('parseResumeText: what it must not do', () => {
  it('returns empty lists, not guesses, for text with no resume sections', () => {
    const parsed = parseResumeText('Hello there, this is just a note.\nNothing else here.');
    expect(parsed.education).toEqual([]);
    expect(parsed.experience).toEqual([]);
    expect(parsed.skills).toEqual([]);
    expect(parsed.languages).toEqual([]);
    expect(parsed.about).toBeUndefined();
  });

  it('handles an empty string', () => {
    expect(parseResumeText('')).toEqual({
      education: [],
      experience: [],
      skills: [],
      languages: [],
    });
  });

  it('skips an education block it cannot give a level to', () => {
    const parsed = parseResumeText('EDUCATION\nSome Random Place\n2010 - 2012');
    expect(parsed.education).toEqual([]);
  });

  it('does not treat programming languages as spoken languages', () => {
    const parsed = parseResumeText('LANGUAGES\nPython, Java, C++');
    expect(parsed.languages).toEqual([]);
  });

  it('drops a date range that ends before it starts, keeping the start', () => {
    const parsed = parseResumeText(
      'EXPERIENCE\nDeveloper at Acme\nMar 2022 - Jan 2021',
    );
    expect(parsed.experience[0]).toMatchObject({ startYear: 2022, startMonth: 3 });
    expect(parsed.experience[0].endYear).toBeUndefined();
  });

  it('never returns more than the profile allows', () => {
    const skills = Array.from({ length: 60 }, (_, i) => `Skill${i}`).join(', ');
    const parsed = parseResumeText(`SKILLS\n${skills}`);
    // The parser reports what the resume lists, up to a bound; the profile sync keeps SKILLS_MAX.
    expect(parsed.skills).toHaveLength(RESUME_LIMITS.SKILLS_PARSED_MAX);

    const jobs = Array.from(
      { length: 15 },
      (_, i) => `Engineer at Company${i}\n${2000 + i} - ${2001 + i}\n`,
    ).join('\n');
    expect(parseResumeText(`EXPERIENCE\n${jobs}`).experience.length).toBeLessThanOrEqual(
      RESUME_LIMITS.ENTRIES_MAX,
    );
  });

  it('drops over-long or sentence-like skills', () => {
    const parsed = parseResumeText(
      `SKILLS\nPython, ${'x'.repeat(80)}, I am very good at working with many different teams`,
    );
    expect(parsed.skills).toEqual(['Python']);
  });

  it('keeps the first of a repeated skill, case-insensitively', () => {
    expect(parseResumeText('SKILLS\nPython, python, PYTHON, Go').skills).toEqual(['Python', 'Go']);
  });

  describe('the about text stays a short summary', () => {
    it('ends at a heading it does not know, instead of swallowing what follows', () => {
      const parsed = parseResumeText(
        [
          'Priya Nair',
          'SUMMARY',
          'Robotics researcher building low-cost sensors for smart agriculture.',
          'PROJECTS & ACHIEVEMENTS',
          'Built a soil moisture sensing prototype that won a state hackathon.',
          'TECHNICAL TOOLS',
          'ROS, Altium, MATLAB',
        ].join('\n'),
      );
      expect(parsed.about).toBe('Robotics researcher building low-cost sensors for smart agriculture.');
    });

    it('keeps only the first paragraph', () => {
      const parsed = parseResumeText(
        'SUMMARY\nFirst paragraph is the real summary.\n\nSecond paragraph is something else entirely.',
      );
      expect(parsed.about).toBe('First paragraph is the real summary.');
    });

    it('stops at a line that is contact details or a dated entry', () => {
      const parsed = parseResumeText(
        'PROFILE\nBackend developer with five years of experience.\nAcme Labs, Jun 2020 - Present\nBuilt the billing service.',
      );
      expect(parsed.about).toBe('Backend developer with five years of experience.');

      const withEmail = parseResumeText('ABOUT ME\nMechanical engineer.\npriya@example.in');
      expect(withEmail.about).toBe('Mechanical engineer.');
    });

    it('cuts a very long paragraph at a sentence end, well under the profile limit', () => {
      const sentence = 'I enjoy building reliable software for farms and factories. ';
      const parsed = parseResumeText(`SUMMARY\n${sentence.repeat(40)}`);
      expect(parsed.about?.length).toBeLessThanOrEqual(RESUME_LIMITS.ABOUT_PARSED_MAX);
      expect(parsed.about?.endsWith('.')).toBe(true);
    });

    it('does not mistake a normal summary line for a heading', () => {
      const parsed = parseResumeText('SUMMARY\nMentor and researcher.\nLoves teaching.');
      expect(parsed.about).toBe('Mentor and researcher. Loves teaching.');
    });
  });
});

describe('parseResumeText: spaced Word layouts', () => {
  const parsed = parseResumeText(
    [
      'JANE DOE',
      'jane@example.com | linkedin.com/in/janedoe | github.com/janedoe | Portfolio: https://janedoe.dev',
      '',
      'EDUCATION',
      'University of Delhi 2018 - 2022',
      '',
      'Bachelor of Technology - Computer Science New Delhi, India 8.5 CGPA',
      '',
      'CERTIFICATIONS',
      'AWS Certified Solutions Architect - Associate | AWS | 2023',
      '',
      'Google Cloud Professional Data Engineer (2024)',
    ].join('\n'),
  );

  it('keeps the institution and dates from a two-column education entry', () => {
    expect(parsed.education[0]).toMatchObject({
      institution: 'University of Delhi',
      level: 'bachelor',
      startYear: 2018,
      endYear: 2022,
      grade: '8.5 CGPA',
    });
  });

  it('reads certifications without splitting a name on an internal hyphen', () => {
    expect(parsed.certifications).toEqual([
      {
        name: 'AWS Certified Solutions Architect - Associate',
        issuer: 'AWS',
        year: 2023,
      },
      { name: 'Google Cloud Professional Data Engineer', year: 2024 },
    ]);
  });

  it('prefers a labelled portfolio over a GitHub profile', () => {
    expect(parsed.linkedin).toBe('https://linkedin.com/in/janedoe');
    expect(parsed.portfolio).toBe('https://janedoe.dev');
  });
});
