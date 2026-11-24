import type { ProfileSetupData } from './api/profileSetup';
import { cardView } from '../post/post-schema';
import { postTypeLabel } from '../post/types';
import { previewEducation, previewExperience } from './entries';

/**
 * "Export" on My Profile: the profile as a one-or-two page PDF resume in one of
 * three templates. Everything is made in the browser from the profile that is
 * already loaded (jsPDF is fetched only when someone exports), so no request is
 * made and nothing leaves the device. The PDF has real, selectable text.
 *
 * An optional "Posted on I2HUB" section lists posts the person published on
 * the platform. It is only there when the person ticks it in the export dialog.
 *
 * Contact details (email, phone) are never printed: the profile hides them by
 * default and a resume file gets passed around. Location and the two profile
 * links are.
 */

export type ResumeTemplateId = 'classic' | 'modern' | 'bold';

export const RESUME_TEMPLATES: readonly { id: ResumeTemplateId; name: string; blurb: string }[] = [
  { id: 'classic', name: 'Classic', blurb: 'One column, serif type. Plain and easy for hiring software to read.' },
  { id: 'modern', name: 'Modern', blurb: 'A coloured side column with your photo, skills and languages.' },
  { id: 'bold', name: 'Bold', blurb: 'A coloured header band, with sections that stand out.' },
];

export interface ResumeItem {
  title: string;
  org: string;
  years: string;
  detail: string;
}

export interface ResumeData {
  name: string;
  headline: string;
  location: string;
  links: { label: string; url: string }[];
  about: string;
  experience: ResumeItem[];
  education: ResumeItem[];
  skills: string[];
  languages: string[];
  certifications: ResumeItem[];
  /** Posts published on I2HUB, when the person chose to include them: title, type, month and the project details. */
  i2hubPosts: ResumeItem[];
  /** A JPEG or PNG data URL, or null. */
  photo: string | null;
}

/** A post the person published on I2HUB, as the export needs it. */
export interface I2hubPost {
  title: string | null;
  postType: string;
  at: string;
  /** The short description the author wrote. */
  excerpt?: string | null;
  /** The type-specific fields the author filled in (domain, mentor, stage, ...). */
  details?: Readonly<Record<string, string>>;
}

/** Most key facts printed under one post. */
const POST_FACTS_MAX = 3;

/** The project details under a post: its key facts on one line, then its description. */
function postDetail(post: I2hubPost): string {
  const view = cardView(post.postType, post.details ?? {});
  const facts = [view.lead, ...view.stats, ...view.facts]
    .filter((f): f is NonNullable<typeof f> => f !== null && f.value.trim() !== '')
    .slice(0, POST_FACTS_MAX)
    .map((f) => `${f.label}: ${f.value}`);
  const description = (post.excerpt ?? '').replace(/\s+/g, ' ').trim();
  return [facts.join('  |  '), description].filter(Boolean).join('\n');
}

const startYear = (years: string) => Number(years.match(/\d{4}/)?.[0] ?? 0);
const newestFirst = (a: ResumeItem, b: ResumeItem) => startYear(b.years) - startYear(a.years);

export function buildResumeData(me: ProfileSetupData, fullName: string, i2hub: readonly I2hubPost[] = []): ResumeData {
  const experience: ResumeItem[] = me.experience
    .map((e) => ({ ...previewExperience(e), detail: '' }))
    .filter((e) => e.title || e.org)
    .sort(newestFirst);
  const education: ResumeItem[] = me.education
    .map((e) => ({ ...previewEducation(e), detail: e.grade.trim() ? `Grade: ${e.grade.trim()}` : '' }))
    .filter((e) => e.title || e.org)
    .sort(newestFirst);

  const latest = experience[0] ?? education[0];
  const links: ResumeData['links'] = [];
  if (me.linkedin.trim()) links.push({ label: 'LinkedIn', url: me.linkedin.trim() });
  if (me.portfolio.trim()) links.push({ label: 'Portfolio', url: me.portfolio.trim() });

  return {
    name: fullName.trim() || (me.username ? `@${me.username}` : 'My profile'),
    headline: latest ? [latest.title, latest.org].filter(Boolean).join(' · ') : '',
    location: me.location.trim(),
    links,
    about: me.about.trim(),
    experience,
    education,
    i2hubPosts: i2hub
      .filter((post) => (post.title ?? '').trim() !== '')
      .map((post) => ({
        title: (post.title ?? '').trim(),
        org: postTypeLabel(post.postType),
        years: new Date(post.at).toLocaleDateString('en', { month: 'short', year: 'numeric' }),
        detail: postDetail(post),
      })),
    certifications: me.certifications
      .filter((c) => c.name.trim() !== '')
      .map((c) => ({
        title: c.name.trim(),
        org: c.issuer.trim(),
        years: c.year.trim(),
        detail: /^https?:\/\//i.test(c.credentialUrl) ? c.credentialUrl.trim() : '',
      })),
    skills: me.skills.map((s) => s.trim()).filter(Boolean),
    languages: me.languages.filter((l) => l.name.trim()).map((l) => (l.level ? `${l.name.trim()} (${l.level})` : l.name.trim())),
    // A data URL (older photos) is used as it is; an uploaded photo is a link on
    // the media host and is turned into a JPEG when the PDF is drawn.
    photo: /^data:image\/(jpeg|png);base64,/.test(me.avatarUrl) || /^https?:\/\//.test(me.avatarUrl) ? me.avatarUrl : null,
  };
}

/**
 * Whether the profile holds enough to make a CV worth downloading: at least one
 * of experience, education, skills or an About text. The one rule for the
 * Export button; pending resume suggestions never block it. Returns the reason
 * when it does not.
 */
export function exportBlocker(me: ProfileSetupData): string | null {
  const has =
    me.experience.some((e) => e.jobTitle.trim() || e.organisation.trim()) ||
    me.education.some((e) => e.institution.trim() || e.degree.trim()) ||
    me.skills.some((s) => s.trim()) ||
    me.about.trim().length > 0;
  return has ? null : 'Add experience, education, skills or an About text to export a CV.';
}

export const resumeFileName =(username: string, template: ResumeTemplateId): string =>
  `${username || 'my'}-resume-${template}.pdf`;

/** The built-in PDF fonts only know Latin letters; anything else is shown as "?" instead of garbage. */
export function pdfSafe(text: string): string {
  return Array.from(text.normalize('NFC'))
    .map((ch) => (ch.charCodeAt(0) <= 255 || '–—‘’“”•…€™'.includes(ch) ? ch : '?'))
    .join('');
}

// ---------------------------------------------------------------- drawing

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const BOTTOM = PAGE_H - 16;
const PT = 0.3528; // millimetres in one point

const INDIGO = '#1E1B4B';
const ACCENT = '#4f46e5';
const SAFFRON = '#FF9933';
const INK = '#0F172A';
const MUTED = '#475569';

type Doc = import('jspdf').jsPDF;

interface Column {
  x: number;
  width: number;
}

/** A cursor that writes down a column and starts a new page when it runs out of room. */
class Writer {
  y: number;
  constructor(
    readonly doc: Doc,
    readonly col: Column,
    private readonly top: number,
    private readonly onNewPage: () => void,
  ) {
    this.y = top;
  }

  ensure(height: number) {
    if (this.y + height <= BOTTOM) return;
    this.doc.addPage();
    this.onNewPage();
    this.y = this.top;
  }

  gap(mm: number) {
    this.y += mm;
  }

  /** Wrapped text; returns nothing, moves the cursor. */
  paragraph(text: string, o: { font: string; style?: string; size: number; color: string; lineGap?: number; indent?: number }) {
    const { doc } = this;
    doc.setFont(o.font, o.style ?? 'normal');
    doc.setFontSize(o.size);
    doc.setTextColor(o.color);
    const lineH = o.size * PT * (o.lineGap ?? 1.4);
    const width = this.col.width - (o.indent ?? 0);
    for (const line of doc.splitTextToSize(pdfSafe(text), width) as string[]) {
      this.ensure(lineH);
      doc.text(line, this.col.x + (o.indent ?? 0), this.y + o.size * PT);
      this.y += lineH;
    }
  }

  /** "Title ........ years" on one line. */
  titleLine(title: string, years: string, o: { font: string; size: number; color: string; yearsColor: string }) {
    const { doc } = this;
    const lineH = o.size * PT * 1.45;
    this.ensure(lineH * 2);
    doc.setFont(o.font, 'bold');
    doc.setFontSize(o.size);
    doc.setTextColor(o.color);
    const yearsW = years ? doc.getTextWidth(pdfSafe(years)) + 4 : 0;
    const lines = doc.splitTextToSize(pdfSafe(title), this.col.width - yearsW) as string[];
    doc.text(lines[0] ?? '', this.col.x, this.y + o.size * PT);
    if (years) {
      doc.setFont(o.font, 'normal');
      doc.setTextColor(o.yearsColor);
      doc.text(pdfSafe(years), this.col.x + this.col.width, this.y + o.size * PT, { align: 'right' });
    }
    this.y += lineH;
    for (const extra of lines.slice(1)) {
      doc.setFont(o.font, 'bold');
      doc.setTextColor(o.color);
      doc.text(extra, this.col.x, this.y + o.size * PT);
      this.y += lineH;
    }
  }
}

async function newDoc(): Promise<Doc> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: 'Resume', creator: 'I2HUB' });
  return doc;
}

function addPhoto(doc: Doc, photo: string | null, x: number, y: number, size: number) {
  if (!photo) return false;
  try {
    doc.addImage(photo, photo.includes('image/png') ? 'PNG' : 'JPEG', x, y, size, size);
    return true;
  } catch {
    return false;
  }
}

/** Experience / education entries in the same look for all three templates. */
function writeEntries(w: Writer, items: ResumeItem[], o: { font: string; size: number; color: string; muted: string }) {
  for (const item of items) {
    w.titleLine(item.title || item.org, item.years, { font: o.font, size: o.size, color: o.color, yearsColor: o.muted });
    if (item.title && item.org) w.paragraph(item.org, { font: o.font, style: 'italic', size: o.size - 0.5, color: o.muted, lineGap: 1.35 });
    if (item.detail) w.paragraph(item.detail, { font: o.font, size: o.size - 0.5, color: o.muted, lineGap: 1.35 });
    w.gap(2.6);
  }
}

function contactLine(data: ResumeData): string {
  return [data.location, ...data.links.map((l) => l.url)].filter(Boolean).join('   |   ');
}

// ---------------------------------------------------------------- templates

async function classic(data: ResumeData): Promise<Doc> {
  const doc = await newDoc();
  const col = { x: MARGIN, width: PAGE_W - MARGIN * 2 };
  const w = new Writer(doc, col, MARGIN, () => undefined);
  const font = 'times';

  doc.setFont(font, 'bold');
  doc.setFontSize(24);
  doc.setTextColor(INK);
  doc.text(pdfSafe(data.name), PAGE_W / 2, w.y + 24 * PT, { align: 'center' });
  w.gap(24 * PT * 1.35);
  if (data.headline) {
    doc.setFont(font, 'italic');
    doc.setFontSize(11.5);
    doc.setTextColor(MUTED);
    doc.text(pdfSafe(data.headline), PAGE_W / 2, w.y + 11.5 * PT, { align: 'center' });
    w.gap(11.5 * PT * 1.5);
  }
  const contact = contactLine(data);
  if (contact) {
    doc.setFont(font, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(MUTED);
    doc.text(pdfSafe(contact), PAGE_W / 2, w.y + 10 * PT, { align: 'center' });
    w.gap(10 * PT * 1.6);
  }

  const heading = (title: string) => {
    w.ensure(14);
    w.gap(3);
    doc.setFont(font, 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(INK);
    doc.text(title.toUpperCase(), MARGIN, w.y + 11.5 * PT);
    w.gap(11.5 * PT * 1.25);
    doc.setDrawColor(INK);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, w.y, PAGE_W - MARGIN, w.y);
    w.gap(2.6);
  };

  if (data.about) {
    heading('Profile');
    w.paragraph(data.about, { font, size: 10.5, color: INK });
  }
  if (data.experience.length) {
    heading('Experience');
    writeEntries(w, data.experience, { font, size: 10.5, color: INK, muted: MUTED });
  }
  if (data.education.length) {
    heading('Education');
    writeEntries(w, data.education, { font, size: 10.5, color: INK, muted: MUTED });
  }
  if (data.certifications.length) {
    heading('Certifications');
    writeEntries(w, data.certifications, { font, size: 10.5, color: INK, muted: MUTED });
  }
  if (data.i2hubPosts.length) {
    heading('Posted on I2HUB');
    writeEntries(w, data.i2hubPosts, { font, size: 10.5, color: INK, muted: MUTED });
  }
  if (data.skills.length) {
    heading('Skills');
    w.paragraph(data.skills.join('  •  '), { font, size: 10.5, color: INK });
  }
  if (data.languages.length) {
    heading('Languages');
    w.paragraph(data.languages.join('  •  '), { font, size: 10.5, color: INK });
  }
  return doc;
}

async function modern(data: ResumeData): Promise<Doc> {
  const doc = await newDoc();
  const SIDE = 64;
  const paintSide = () => {
    doc.setFillColor(INDIGO);
    doc.rect(0, 0, SIDE, PAGE_H, 'F');
  };
  paintSide();

  // The side column (first page only): photo, place, links, skills, languages.
  const side = new Writer(doc, { x: 8, width: SIDE - 16 }, 12, () => undefined);
  if (addPhoto(doc, data.photo, 8, side.y, 36)) side.gap(36 + 6);
  const sideHeading = (title: string) => {
    side.gap(3);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(SAFFRON);
    doc.text(title.toUpperCase(), 8, side.y + 9 * PT);
    side.gap(9 * PT * 1.9);
  };
  const sideText = (text: string) => side.paragraph(text, { font: 'helvetica', size: 9, color: '#E0E7FF', lineGap: 1.45 });
  if (data.location) {
    sideHeading('Location');
    sideText(data.location);
  }
  if (data.links.length) {
    sideHeading('Links');
    for (const link of data.links) sideText(`${link.label}: ${link.url}`);
  }
  if (data.skills.length) {
    sideHeading('Skills');
    for (const skill of data.skills.slice(0, 24)) sideText(skill);
  }
  if (data.languages.length) {
    sideHeading('Languages');
    for (const language of data.languages) sideText(language);
  }

  // The main column starts at the top of the page and carries on over the side-colour on later pages.
  const main = new Writer(doc, { x: SIDE + 10, width: PAGE_W - SIDE - 10 - MARGIN }, 16, paintSide);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(23);
  doc.setTextColor(INDIGO);
  const nameLines = doc.splitTextToSize(pdfSafe(data.name), main.col.width) as string[];
  for (const line of nameLines) {
    doc.text(line, main.col.x, main.y + 23 * PT);
    main.gap(23 * PT * 1.25);
  }
  if (data.headline) main.paragraph(data.headline, { font: 'helvetica', size: 11, color: ACCENT, lineGap: 1.4 });
  main.gap(4);

  const heading = (title: string) => {
    main.ensure(14);
    main.gap(2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(INDIGO);
    doc.text(title.toUpperCase(), main.col.x, main.y + 11 * PT);
    main.gap(11 * PT * 1.3);
    doc.setDrawColor(SAFFRON);
    doc.setLineWidth(0.7);
    doc.line(main.col.x, main.y, main.col.x + 14, main.y);
    main.gap(3);
  };
  if (data.about) {
    heading('About');
    main.paragraph(data.about, { font: 'helvetica', size: 10, color: INK, lineGap: 1.5 });
  }
  if (data.experience.length) {
    heading('Experience');
    writeEntries(main, data.experience, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.education.length) {
    heading('Education');
    writeEntries(main, data.education, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.certifications.length) {
    heading('Certifications');
    writeEntries(main, data.certifications, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.i2hubPosts.length) {
    heading('Posted on I2HUB');
    writeEntries(main, data.i2hubPosts, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  return doc;
}

async function bold(data: ResumeData): Promise<Doc> {
  const doc = await newDoc();
  const BAND = 44;
  doc.setFillColor(INDIGO);
  doc.rect(0, 0, PAGE_W, BAND, 'F');
  doc.setFillColor(SAFFRON);
  doc.rect(0, BAND, PAGE_W, 2.2, 'F');

  let textX = MARGIN;
  if (addPhoto(doc, data.photo, MARGIN, 7, 30)) textX = MARGIN + 30 + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(23);
  doc.setTextColor('#FFFFFF');
  const nameLines = (doc.splitTextToSize(pdfSafe(data.name), PAGE_W - textX - MARGIN) as string[]).slice(0, 2);
  let ty = 11;
  for (const line of nameLines) {
    doc.text(line, textX, ty + 23 * PT);
    ty += 23 * PT * 1.2;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(SAFFRON);
  if (data.headline) {
    doc.text(pdfSafe(data.headline), textX, ty + 11 * PT + 1);
    ty += 11 * PT * 1.5 + 1;
  }
  doc.setFontSize(9);
  doc.setTextColor('#E0E7FF');
  const contact = contactLine(data);
  if (contact) doc.text(pdfSafe(contact), textX, ty + 9 * PT + 1);

  const w = new Writer(doc, { x: MARGIN, width: PAGE_W - MARGIN * 2 }, BAND + 10, () => undefined);
  const heading = (title: string) => {
    w.ensure(14);
    w.gap(2);
    doc.setFillColor(ACCENT);
    doc.rect(MARGIN, w.y, 1.6, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(INDIGO);
    doc.text(title.toUpperCase(), MARGIN + 4.2, w.y + 4.2);
    w.gap(8.2);
  };
  if (data.about) {
    heading('Profile');
    w.paragraph(data.about, { font: 'helvetica', size: 10, color: INK, lineGap: 1.5 });
  }
  if (data.experience.length) {
    heading('Experience');
    writeEntries(w, data.experience, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.education.length) {
    heading('Education');
    writeEntries(w, data.education, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.certifications.length) {
    heading('Certifications');
    writeEntries(w, data.certifications, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.i2hubPosts.length) {
    heading('Posted on I2HUB');
    writeEntries(w, data.i2hubPosts, { font: 'helvetica', size: 10, color: INK, muted: MUTED });
  }
  if (data.skills.length) {
    heading('Skills');
    w.paragraph(data.skills.join('   •   '), { font: 'helvetica', size: 10, color: INK, lineGap: 1.6 });
  }
  if (data.languages.length) {
    heading('Languages');
    w.paragraph(data.languages.join('   •   '), { font: 'helvetica', size: 10, color: INK, lineGap: 1.6 });
  }
  return doc;
}

const RENDERERS: Record<ResumeTemplateId, (data: ResumeData) => Promise<Doc>> = { classic, modern, bold };

/** Makes the PDF for one template. */
/**
 * The PDF library embeds only JPEG/PNG data, so an uploaded photo (a WebP on the
 * media host) is drawn onto a canvas and re-encoded as a JPEG data URL. If it
 * cannot be loaded, the resume is made without a photo rather than failing.
 */
export async function photoAsDataUrl(photo: string | null): Promise<string | null> {
  if (!photo || photo.startsWith('data:')) return photo;
  try {
    const response = await fetch(photo, { credentials: 'omit' });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

export async function renderResumePdf(data: ResumeData, template: ResumeTemplateId): Promise<Blob> {
  const doc = await RENDERERS[template]({ ...data, photo: await photoAsDataUrl(data.photo) });
  return doc.output('blob');
}
