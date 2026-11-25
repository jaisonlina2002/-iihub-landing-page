import type { ResumeApplied } from './api/profileSetup';

/**
 * The resume upload's client-side helpers: the file check before upload, and
 * the sentence that says what an upload changed. Reading the resume and saving
 * it to the profile happen on the server (no review step).
 */

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Client-side feedback only; the server repeats and extends these checks. */
export async function validateResumeFile(file: File): Promise<string | null> {
  const extension = file.name.toLowerCase().match(/\.(pdf|docx)$/)?.[1];
  if (!extension) return 'Upload a PDF or Word (.docx) file.';
  if (!file.size) return 'That file is empty.';
  if (file.size > RESUME_MAX_BYTES) return 'That file is larger than 5 MB.';

  const mime = file.type.split(';')[0].trim().toLowerCase();
  const accepted = extension === 'pdf'
    ? ['application/pdf', 'application/x-pdf', 'application/force-download', 'application/octet-stream']
    : ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream'];
  if (mime && !accepted.includes(mime)) return 'The file type does not match its extension.';

  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new Error('Could not read the file. Please try again.'));
    };
    reader.onerror = () => reject(new Error('Could not read the file. Please try again.'));
    reader.onabort = () => reject(new Error('File reading was cancelled. Please try again.'));
    reader.readAsArrayBuffer(file.slice(0, 5));
  });
  const signature = extension === 'pdf' ? [0x25, 0x50, 0x44, 0x46, 0x2d] : [0x50, 0x4b, 0x03, 0x04];
  return signature.every((value, index) => bytes[index] === value)
    ? null
    : 'The file content does not match its extension.';
}

/**
 * "Added 3 jobs, 1 education entry and 30 skills." - what an upload changed,
 * plus anything that did not fit a profile limit. Empty when nothing changed.
 */
export function describeApplied(applied: ResumeApplied): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const added: string[] = [];
  if (applied.experience) added.push(plural(applied.experience, 'job', 'jobs'));
  if (applied.education) added.push(plural(applied.education, 'education entry', 'education entries'));
  if (applied.skills) added.push(plural(applied.skills, 'skill', 'skills'));
  if (applied.certifications) added.push(plural(applied.certifications, 'certification', 'certifications'));
  if (applied.languages) added.push(plural(applied.languages, 'language', 'languages'));
  if (applied.details) added.push(plural(applied.details, 'profile detail', 'profile details'));
  const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0];
  const parts: string[] = [];
  if (added.length) parts.push(`Added ${list(added)}.`);
  if (applied.corrected) parts.push(`Corrected ${plural(applied.corrected, 'entry', 'entries')} from an earlier upload.`);
  if (applied.adopted) parts.push(`Recognised ${plural(applied.adopted, 'entry', 'entries')} from an earlier upload.`);
  if (applied.removed) parts.push(`Removed ${plural(applied.removed, 'old value', 'old values')} from an earlier upload.`);
  const preserved = applied.preserved.education + applied.preserved.experience;
  if (preserved) parts.push(`Kept ${plural(preserved, 'existing entry', 'existing entries')} this resume does not list.`);
  if (!added.length && !applied.corrected && !applied.adopted && !applied.removed && !preserved) {
    parts.push('Everything in this resume was already on your profile.');
  }
  const skipped = applied.skipped;
  if (skipped.skills) {
    const verb = skipped.skills === 1 ? 'was' : 'were';
    parts.push(`${plural(skipped.skills, 'resume skill', 'resume skills')} ${verb} not added because the 30-skill limit is full.`);
  }
  if (skipped.experience || skipped.education) parts.push('Some resume entries were not added because the 10-entry limit is full.');
  return parts.join(' ');
}
