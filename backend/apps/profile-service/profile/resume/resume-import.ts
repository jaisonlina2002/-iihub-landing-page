import type { ParsedResume } from './resume-parser';

export const RESUME_PARSER_VERSION = '2026-11-24.1';

export interface ResumeImportMeta {
  checksum: string;
  fileName: string | null;
  fileKind: 'pdf' | 'docx' | null;
  extractor: string;
  reader: string;
  textLength: number;
  evidence?: Record<string, unknown> | null;
}

export function profileOnlyParsed(parsed: ParsedResume): ParsedResume {
  return {
    location: parsed.location,
    about: parsed.about,
    education: parsed.education,
    experience: parsed.experience,
    skills: parsed.skills,
    languages: parsed.languages,
    linkedin: parsed.linkedin,
    portfolio: parsed.portfolio,
    certifications: parsed.certifications ?? [],
  };
}

export function parsedFromJson(value: unknown): ParsedResume | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Partial<ParsedResume>;
  if (
    !Array.isArray(row.education) ||
    !Array.isArray(row.experience) ||
    !Array.isArray(row.skills) ||
    !Array.isArray(row.languages)
  ) {
    return null;
  }
  return profileOnlyParsed(row as ParsedResume);
}
