import type { ProfileSetupData } from './api/profileSetup';
import { RESUME_TEMPLATES, buildResumeData, exportBlocker, pdfSafe, resumeFileName } from './resumePdf';

const empty = { month: '', year: '' };
const me: ProfileSetupData = {
  username: 'asha',
  location: 'Chennai, Tamil Nadu',
  dateOfBirth: '',
  about: 'Builds robots and drones.',
  avatarUrl: '',
  coverUrl: 'preset:saffron',
  personas: ['Student'],
  education: [
    { institution: 'IIT Madras', level: 'Bachelor', degree: 'B.Tech Mechatronics', grade: '8.9 CGPA', start: { month: '8', year: '2022' }, end: { month: '5', year: '2026' }, current: false },
    { institution: 'KV School', level: 'Higher secondary', degree: '', grade: '', start: { month: '4', year: '2018' }, end: { month: '3', year: '2022' }, current: false },
  ],
  experience: [{ organisation: 'Acme Labs', jobTitle: 'Robotics Intern', start: { month: '1', year: '2026' }, end: empty, current: true }],
  skills: ['ROS2', 'Python'],
  languages: [{ name: 'Tamil', level: 'Native' }, { name: '', level: 'Conversational' }],
  certifications: [
    { name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', year: '2025', credentialUrl: 'https://aws.amazon.com/verify/abc' },
    { name: '', issuer: 'Nobody', year: '', credentialUrl: '' },
    { name: 'NPTEL Python', issuer: 'IIT Madras', year: '', credentialUrl: 'javascript:alert(1)' },
  ],
  linkedin: 'https://linkedin.com/in/asha',
  portfolio: '',
};

describe('resume data', () => {
  it('collects what the profile shows, newest first, with no email or phone and no empty rows', () => {
    const data = buildResumeData(me, 'Asha Rao');
    expect(data.name).toBe('Asha Rao');
    expect(data.headline).toBe('Robotics Intern · Acme Labs');
    expect(data.education.map((e) => e.title)).toEqual(['B.Tech Mechatronics', 'Higher secondary']);
    expect(data.education[0].detail).toBe('Grade: 8.9 CGPA');
    expect(data.experience[0].years).toBe('2026 – Present');
    expect(data.languages).toEqual(['Tamil (Native)']);
    expect(data.links).toEqual([{ label: 'LinkedIn', url: 'https://linkedin.com/in/asha' }]);
    expect(JSON.stringify(data)).not.toMatch(/phone|preset:/i);
  });

  it('lists the certifications, leaves out unnamed ones, and only prints web links', () => {
    expect(buildResumeData(me, 'Asha Rao').certifications).toEqual([
      { title: 'AWS Cloud Practitioner', org: 'Amazon Web Services', years: '2025', detail: 'https://aws.amazon.com/verify/abc' },
      { title: 'NPTEL Python', org: 'IIT Madras', years: '', detail: '' },
    ]);
  });

  it('gives each posted project its key facts and its description', () => {
    const data = buildResumeData(me, 'Asha Rao', [
      {
        title: 'Soil rover',
        postType: 'ug_stem_project',
        at: '2026-10-30T10:00:00Z',
        excerpt: 'A low-cost rover   that reads\nsoil moisture.',
        details: { institution: 'IIT Patna', domain: 'Agriculture and drone systems', mentor: 'Dr. Meera Iyer', ignored: 'x' },
      },
      { title: 'Bare post', postType: 'thesis', at: '2026-10-30T10:00:00Z' },
    ]);
    const [rover, bare] = data.i2hubPosts;
    expect(rover.detail.split('\n')).toHaveLength(2);
    expect(rover.detail).toContain('Dr. Meera Iyer');
    expect(rover.detail.split('\n')[1]).toBe('A low-cost rover that reads soil moisture.');
    // At most three facts on the first line.
    expect(rover.detail.split('\n')[0].split('  |  ').length).toBeLessThanOrEqual(3);
    // A post with no description or details just has none.
    expect(bare.detail).toBe('');
  });

  it('falls back to the handle when there is no name, and keeps only a JPEG or PNG photo', () => {
    expect(buildResumeData(me, '').name).toBe('@asha');
    expect(buildResumeData({ ...me, avatarUrl: 'data:image/webp;base64,AAAA' }, 'A').photo).toBeNull();
    expect(buildResumeData({ ...me, avatarUrl: 'data:image/jpeg;base64,AAAA' }, 'A').photo).toContain('image/jpeg');
  });

  it('shows letters the PDF fonts cannot print as "?" and keeps the ones they can', () => {
    expect(pdfSafe('José – Ünal’s “lab”')).toBe('José – Ünal’s “lab”');
    expect(pdfSafe('அசா Rao')).toBe('??? Rao');
  });

  it('names the file after the person and the template', () => {
    expect(resumeFileName('asha', 'modern')).toBe('asha-resume-modern.pdf');
    expect(resumeFileName('', 'bold')).toBe('my-resume-bold.pdf');
  });
});

describe('export minimum', () => {
  it('allows export once any section a CV prints has content', () => {
    expect(exportBlocker(me)).toBeNull();
    const bare = { ...me, about: ' ', education: [], experience: [], skills: [] };
    expect(exportBlocker(bare)).toMatch(/Add experience, education, skills or an About text/);
    expect(exportBlocker({ ...bare, skills: ['Python'] })).toBeNull();
    expect(exportBlocker({ ...bare, about: 'Builds robots.' })).toBeNull();
    expect(exportBlocker({ ...bare, education: me.education.slice(0, 1) })).toBeNull();
    expect(exportBlocker({ ...bare, experience: me.experience })).toBeNull();
  });
});

describe('resume templates', () => {
  it('offers three templates', () => {
    expect(RESUME_TEMPLATES.map((t) => t.id)).toEqual(['classic', 'modern', 'bold']);
  });
});
