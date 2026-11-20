/**
 * @jest-environment node
 *
 * jsPDF needs TextEncoder, which the browser has and jsdom (the default test
 * environment) does not, so the real PDF rendering is tested in Node.
 */
import type { ProfileSetupData } from '../api/profileSetup';
import { RESUME_TEMPLATES, buildResumeData, renderResumePdf } from './resumePdf';

const empty = { month: '', year: '' };
const me: ProfileSetupData = {
  username: 'asha',
  location: 'Chennai, Tamil Nadu',
  dateOfBirth: '',
  about: 'Builds robots and drones.',
  avatarUrl: '',
  coverUrl: '',
  personas: ['Student'],
  education: [
    { institution: 'IIT Madras', level: 'Bachelor', degree: 'B.Tech Mechatronics', grade: '8.9 CGPA', start: { month: '8', year: '2022' }, end: { month: '5', year: '2026' }, current: false },
  ],
  experience: [{ organisation: 'Acme Labs', jobTitle: 'Robotics Intern', start: { month: '1', year: '2026' }, end: empty, current: true }],
  skills: ['ROS2', 'Python'],
  languages: [{ name: 'Tamil', level: 'Native' }],
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon Web Services', year: '2025', credentialUrl: '' }],
  linkedin: 'https://linkedin.com/in/asha',
  portfolio: '',
};

const pages = async (blob: Blob) => ((await blob.text()).match(/\/Type\s*\/Page\b/g) ?? []).length;

describe('resume PDF rendering', () => {
  it.each(RESUME_TEMPLATES.map((t) => t.id))('makes a real PDF with the %s template', async (id) => {
    const blob = await renderResumePdf(buildResumeData(me, 'Asha Rao'), id);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1500);
    expect((await blob.text()).startsWith('%PDF-')).toBe(true);
    expect(await pages(blob)).toBe(1);
  });

  it('adds the I2HUB posts section in every template only when posts are given', async () => {
    const posts = [{ title: 'Soil rover', postType: 'ug_stem_project', at: '2026-10-30T10:00:00Z' }];
    for (const { id } of RESUME_TEMPLATES) {
      const without = await renderResumePdf(buildResumeData(me, 'Asha Rao'), id);
      const withPosts = await renderResumePdf(buildResumeData(me, 'Asha Rao', posts), id);
      expect(withPosts.size).toBeGreaterThan(without.size);
    }
    expect(buildResumeData(me, 'Asha Rao', posts).i2hubPosts).toEqual([
      { title: 'Soil rover', org: 'UG STEM Project', years: 'Oct 2026', detail: '' },
    ]);
    // Project details make the section longer.
    const detailed = [{ ...posts[0], excerpt: 'A low-cost rover that reads soil moisture and maps it for farmers.', details: { domain: 'Agriculture' } }];
    for (const { id } of RESUME_TEMPLATES) {
      const plain = await renderResumePdf(buildResumeData(me, 'Asha Rao', posts), id);
      const rich = await renderResumePdf(buildResumeData(me, 'Asha Rao', detailed), id);
      expect(rich.size).toBeGreaterThan(plain.size);
    }
    // A post with no title is left out rather than printed blank.
    expect(buildResumeData(me, 'Asha Rao', [{ title: null, postType: 'thesis', at: '2026-10-30T10:00:00Z' }]).i2hubPosts).toEqual([]);
  });

  it('carries on to a second page when there is a lot to say', async () => {
    const long = { ...me, about: 'Word '.repeat(900), skills: Array.from({ length: 30 }, (_, i) => `Skill ${i}`) };
    for (const { id } of RESUME_TEMPLATES) {
      expect(await pages(await renderResumePdf(buildResumeData(long, 'Asha Rao'), id))).toBeGreaterThanOrEqual(2);
    }
  });
});
