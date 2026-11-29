/* eslint-disable @typescript-eslint/no-explicit-any */
// Integration layer for the profile-setup flow (M2-4-05 backend, real API).
//
//   GET  /api/profile/setup
//   PUT  /api/profile/setup/step-1 | step-2 | step-3
//   POST /api/profile/resume         (multipart, field "resume"; stores it)
//   GET /api/profile/resume, GET /api/profile/resume/file, DELETE /api/profile/resume
//   GET  /api/profile/username-available?username=x
//
// The form uses display values ("Student", "Higher secondary", "College-only").
// This file maps them to API values ("student", "higher_secondary",
// "college_only"). The API rejects unknown keys with 400, so only the exact
// keys from the contract are sent.

import {
  levelFromApi,
  levelToApi,
  savableEducation,
  savableExperience,
  type EducationFields,
  type ExperienceFields,
  type ExperienceProject,
  type MonthYear,
  type PageLink,
} from "../entries";
import { safeServerText } from "@shared/api/user-message";
import { API_BASE_URL } from "@/shared/api-client/client";

// The same backend origin as every other API helper. A blank default sent these
// calls to the web server itself, which answers 404, and the feed then showed
// "Your session has ended" right after signing in.
const API_BASE = API_BASE_URL;

// ---------- Types used by the page ----------

export type ProfileStep1Payload = {
  username?: string;
  location?: string;
  /** "YYYY-MM-DD"; private. Left out when empty. */
  dateOfBirth?: string;
  about?: string;
  /** A small image data URL or https link; "" removes the picture. */
  avatarUrl?: string;
  personas?: string[];
};

// Step 2 sends the full lists it is showing and retains saved row identifiers.
export type ProfileStep2Payload = {
  education: EducationFields[];
  experience: ExperienceFields[];
  appendOnly?: boolean;
};

/** A certification as the form holds it. `year` is "" or a four-digit year; `credentialUrl` is "" or a web link. */
export type Certification = {
  name: string;
  issuer: string;
  year: string;
  credentialUrl: string;
};

export type ProfileStep3Payload = {
  skills?: string[];
  languages?: { name: string; level: string }[];
  certifications?: Certification[];
  linkedin?: string;
  portfolio?: string;
};

// The saved setup, in the same display format the form uses.
export type ProfileSetupData = {
  username: string;
  location: string;
  /** "YYYY-MM-DD", or "" when not added. Only ever the signed-in person's own. */
  dateOfBirth: string;
  about: string;
  avatarUrl: string;
  /** The profile card cover: "preset:<id>", a small image data URL, or "" for the default. */
  coverUrl: string;
  personas: string[];
  education: EducationFields[];
  experience: ExperienceFields[];
  skills: string[];
  languages: { name: string; level: string }[];
  certifications: Certification[];
  linkedin: string;
  portfolio: string;
};

// ---------- Request helper ----------

// If your project keeps the access token somewhere (see client.ts), return
// { Authorization: `Bearer ${token}` } here. Cookies (i2hub_at) are also
// sent because of credentials: "include".
function authHeaders(): Record<string, string> {
  return {};
}

function fallbackMessage(status: number): string {
  if (status === 401) return "Your session has ended. Please sign in again.";
  if (status === 409) return "This username is already taken.";
  if (status === 429)
    return "You can change your username only once every 30 days.";
  if (status === 400) return "Please check the details you entered and try again.";
  if (status === 413) return "That file is too large. Choose one under 5 MB.";
  return "Something went wrong. Please try again.";
}

async function request<T>(
  method: "GET" | "PUT" | "POST" | "DELETE",
  path: string,
  body?: object | FormData,
  timeoutMs?: number,
): Promise<T> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const controller = timeoutMs ? new AbortController() : undefined;
  const timer = controller && timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  const timeoutMessage = isForm
    ? "The upload took too long. Check your saved resume before trying again."
    : method === "PUT"
      ? "Saving took too long. Reload your profile before trying again."
      : "Reading your profile took too long. Please try again.";
  try {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method,
        // A file upload must NOT set Content-Type: the browser adds the
        // multipart boundary itself.
        headers: isForm
          ? { ...authHeaders() }
          : { "Content-Type": "application/json", ...authHeaders() },
        credentials: "include",
        body: !body ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
        signal: controller?.signal,
      });
    } catch {
      if (controller?.signal.aborted) throw new Error(timeoutMessage);
      throw new Error("We could not reach the server. Check your connection and try again.");
    }

    let data: any = null;
    try {
      data = await res.json();
    } catch {
      if (controller?.signal.aborted) throw new Error(timeoutMessage);
      // response had no JSON body
    }

    if (!res.ok) {
      if (isForm && path === "/api/profile/resume" && res.status === 503) {
        throw new Error("Resume processing is temporarily unavailable. Please try again later.");
      }
      // Show the server's own message (409 username taken, 429 cooldown, ...)
      const message = safeServerText(res.status, data?.message ?? data?.error);
      throw new Error(message ?? fallbackMessage(res.status));
    }

    return data as T;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// ---------- Value mapping: form -> API ----------

const toApiPersona = (p: string) => p.trim().toLowerCase();

const toApiLevel = levelToApi;

function mapStep1(p: ProfileStep1Payload) {
  return {
    username: p.username,
    location: p.location,
    dateOfBirth: p.dateOfBirth || undefined,
    about: p.about,
    avatarUrl: p.avatarUrl,
    personas: p.personas?.map(toApiPersona),
  };
}

/** The linked page from the server's { id, page: { kind, slug, name } }, or null. */
function pageLinkFrom(id: unknown, page: any): PageLink | null {
  if (typeof id !== "string" || !page || (page.kind !== "organization" && page.kind !== "institution")) {
    return null;
  }
  return { kind: page.kind, id, name: str(page.name), slug: typeof page.slug === "string" ? page.slug : null };
}

const yearOf = (v: MonthYear) => (v.year.trim() ? Number(v.year) : undefined);
// A month only means something next to a year.
const monthOf = (v: MonthYear) =>
  v.year.trim() && v.month ? Number(v.month) : undefined;

function mapStep2(p: ProfileStep2Payload) {
  return {
    preserveIds: true,
    appendOnly: p.appendOnly || undefined,
    // Both lists are always sent, so removing the last entry clears it.
    education: savableEducation(p.education).map((e: EducationFields) => ({
      id: e.id,
      institution: e.institution.trim(),
      // A picked page links this entry to the institution's People tab.
      institutionId: e.page?.kind === 'institution' ? e.page.id : undefined,
      level: toApiLevel(e.level),
      degree: e.degree.trim() || undefined,
      startYear: yearOf(e.start),
      startMonth: monthOf(e.start),
      // Still studying: no end date is sent.
      endYear: e.current ? undefined : yearOf(e.end),
      endMonth: e.current ? undefined : monthOf(e.end),
      grade: e.grade.trim() || undefined,
    })),
    experience: savableExperience(p.experience).map((e: ExperienceFields) => ({
      id: e.id,
      organisation: e.organisation.trim(),
      organizationId: e.page?.kind === 'organization' ? e.page.id : undefined,
      institutionId: e.page?.kind === 'institution' ? e.page.id : undefined,
      title: e.jobTitle.trim(), // jobTitle -> title
      startYear: yearOf(e.start),
      startMonth: monthOf(e.start),
      // Still works here: no end date is sent.
      endYear: e.current ? undefined : yearOf(e.end),
      endMonth: e.current ? undefined : monthOf(e.end),
      // Projects worked on at this organisation; only filled ones ride along.
      projects: (e.projects ?? [])
        .filter((project: ExperienceProject) => project.projectName.trim() !== "")
        .map((project: ExperienceProject) => ({
          projectName: project.projectName.trim(),
          projectRole: project.projectRole.trim() || undefined,
          techStack: project.techStack.trim() || undefined,
          projectDescription: project.projectDescription.trim() || undefined,
          projectUrl: project.projectUrl.trim() || undefined,
          githubUrl: project.githubUrl.trim() || undefined,
        })),
    })),
  };
}

function mapStep3(p: ProfileStep3Payload) {
  return {
    skills: p.skills,
    languages: p.languages,
    // Blank rows are dropped; a year or link left empty is not sent at all.
    certifications: p.certifications
      ?.filter((c) => c.name.trim() !== "" || c.issuer.trim() !== "")
      .map((c) => ({
        name: c.name.trim(),
        issuer: c.issuer.trim(),
        year: /^\d{4}$/.test(c.year.trim()) ? Number(c.year.trim()) : undefined,
        credentialUrl: c.credentialUrl.trim() || undefined,
      })),
    linkedin: p.linkedin,
    portfolio: p.portfolio,
  };
}

// ---------- Value mapping: API -> form ----------

const capitalise = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

const fromApiPersona = (p: string) => capitalise(String(p).toLowerCase());

const fromApiLevel = levelFromApi;

const str = (v: unknown) =>
  v === undefined || v === null ? "" : String(v);

const monthYearFrom = (month: unknown, year: unknown): MonthYear => ({
  month: month ? String(month) : "",
  year: str(year),
});

function fromApi(response: any): ProfileSetupData {
  // Works whether the API returns the setup directly or inside "setup".
  const raw = response?.setup ?? response ?? {};
  const education: any[] = Array.isArray(raw.education) ? raw.education : [];
  const experience: any[] = Array.isArray(raw.experience) ? raw.experience : [];

  return {
    username: str(raw.username),
    location: str(raw.location),
    dateOfBirth: str(raw.dateOfBirth),
    about: str(raw.about),
    avatarUrl: str(raw.avatarUrl),
    coverUrl: str(raw.coverUrl),
    personas: Array.isArray(raw.personas)
      ? raw.personas.map(fromApiPersona)
      : [],
    education: education.map((edu) => ({
      id: typeof edu.id === "string" ? edu.id : undefined,
      institution: str(edu.institution),
      page: pageLinkFrom(edu.institutionId, edu.page),
      level: edu.level ? fromApiLevel(edu.level) : "",
      degree: str(edu.degree),
      grade: str(edu.grade),
      start: monthYearFrom(edu.startMonth, edu.startYear),
      end: monthYearFrom(edu.endMonth, edu.endYear),
      // No end date saved = still studying.
      current: Boolean(edu.startYear) && !edu.endYear,
    })),
    experience: experience.map((exp) => ({
      id: typeof exp.id === "string" ? exp.id : undefined,
      organisation: str(exp.organisation),
      page: pageLinkFrom(exp.organizationId ?? exp.institutionId, exp.page),
      jobTitle: str(exp.title), // title -> jobTitle
      start: monthYearFrom(exp.startMonth, exp.startYear),
      end: monthYearFrom(exp.endMonth, exp.endYear),
      // No end date saved = current role.
      current: Boolean(exp.startYear) && !exp.endYear,
      // Projects under this role, when the server stored them.
      projects: Array.isArray(exp.projects)
        ? exp.projects
            .filter((p: any) => str(p?.projectName) !== "")
            .map((p: any) => ({
              projectName: str(p?.projectName),
              projectRole: str(p?.projectRole),
              techStack: str(p?.techStack),
              projectDescription: str(p?.projectDescription),
              projectUrl: str(p?.projectUrl),
              githubUrl: str(p?.githubUrl),
            }))
        : undefined,
    })),
    skills: Array.isArray(raw.skills) ? raw.skills.map(String) : [],
    languages: Array.isArray(raw.languages)
      ? raw.languages.map((l: any) => ({
          name: str(l?.name),
          level: str(l?.level) || "Conversational",
        }))
      : [],
    certifications: Array.isArray(raw.certifications)
      ? raw.certifications.map((c: any) => ({
          name: str(c?.name),
          issuer: str(c?.issuer),
          year: c?.year ? String(c.year) : "",
          credentialUrl: str(c?.credentialUrl),
        }))
      : [],
    linkedin: str(raw.linkedin),
    portfolio: str(raw.portfolio),
  };
}

// ---------- Public functions ----------

function requireCompleteProfile(response: unknown): void {
  const outer = response && typeof response === "object" && !Array.isArray(response)
    ? response as Record<string, unknown> : null;
  const raw = outer?.setup ?? outer;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Could not read your profile. Please try again.");
  }
  const data = raw as Record<string, unknown>;
  const skills = data.skills;
  const languages = data.languages;
  const education = data.education;
  const experience = data.experience;
  const personas = data.personas;
  if (
    typeof data.username !== "string" ||
    !["education", "experience", "skills", "languages", "personas", "certifications"].every((key) => Array.isArray(data[key])) ||
    !["location", "about", "linkedin", "portfolio", "dateOfBirth", "avatarUrl", "coverUrl"].every(
      (key) => key in data && (data[key] === null || typeof data[key] === "string"),
    ) ||
    !Array.isArray(skills) || !skills.every((skill) => typeof skill === "string") ||
    !Array.isArray(personas) || !personas.every((persona) => typeof persona === "string") ||
    !Array.isArray(education) || !education.every((entry: unknown) =>
      entry !== null && typeof entry === "object" &&
      "id" in entry && typeof entry.id === "string" &&
      "institution" in entry && typeof entry.institution === "string" &&
      "level" in entry && typeof entry.level === "string",
    ) ||
    !Array.isArray(experience) || !experience.every((entry: unknown) =>
      entry !== null && typeof entry === "object" &&
      "id" in entry && typeof entry.id === "string" &&
      "organisation" in entry && typeof entry.organisation === "string" &&
      "title" in entry && typeof entry.title === "string",
    ) ||
    !Array.isArray(languages) || !languages.every((language: unknown) =>
      language !== null && typeof language === "object" &&
      "name" in language && typeof language.name === "string" &&
      "level" in language && typeof language.level === "string",
    )
  ) {
    throw new Error("Could not read your complete profile. Please try again.");
  }
}

// Loads the saved setup so the form can show it after a reload.
export async function getProfileSetup(options?: { timeoutMs?: number; requireComplete?: boolean }): Promise<ProfileSetupData> {
  const response = await request<any>("GET", "/api/profile/setup", undefined, options?.timeoutMs);
  if (options?.requireComplete) requireCompleteProfile(response);
  return fromApi(response);
}

// Saves one step. Every PUT returns the full saved setup, so the page
// reloads its state from the returned value.
export async function saveProfileStep(
  step: 1 | 2 | 3,
  payload: object,
  options?: { timeoutMs?: number; requireComplete?: boolean },
): Promise<ProfileSetupData> {
  const body =
    step === 1
      ? mapStep1(payload as ProfileStep1Payload)
      : step === 2
        ? mapStep2(payload as ProfileStep2Payload)
        : mapStep3(payload as ProfileStep3Payload);

  const response = await request<any>(
    "PUT",
    `/api/profile/setup/step-${step}`,
    body,
    options?.timeoutMs,
  );
  if (options?.requireComplete) requireCompleteProfile(response);
  return fromApi(response);
}

// Sets the cover across the profile card ("" goes back to the default).
export async function saveCover(cover: string): Promise<string> {
  const response = await request<{ coverUrl: string | null }>("PUT", "/api/profile/cover", { cover });
  return response.coverUrl ?? "";
}

export async function checkUsername(
  username: string
): Promise<{ available: boolean }> {
  const data = await request<{ username: string; available: boolean }>(
    "GET",
    `/api/profile/username-available?username=${encodeURIComponent(username)}`
  );
  return { available: data.available };
}

// ---------- Resume ----------

// What the server found in a resume. The server fills only missing profile
// fields, returns the saved profile, and the page lets the person edit every
// step afterwards. (The resume file itself is kept by the server; see StoredResume.)
export type ParsedResume = {
  fullName?: string;
  email?: string;
  location?: string;
  about?: string;
  education: {
    institution: string;
    level: string;
    degree?: string;
    startYear?: number;
    startMonth?: number;
    endYear?: number;
    endMonth?: number;
    grade?: string;
  }[];
  experience: {
    organisation: string;
    title: string;
    startYear?: number;
    startMonth?: number;
    endYear?: number;
    endMonth?: number;
  }[];
  skills: string[];
  languages: { name: string; level: string }[];
  linkedin?: string;
  portfolio?: string;
  /** Read from the resume but not saved: the profile has no section for them. */
  projects?: { name: string; subtitle?: string; date?: string; description?: string }[];
  achievements?: string[];
  certifications?: { name: string; issuer?: string; year?: number }[];
};

/** What one resume upload changed on the profile (counts only). */
export type ResumeApplied = {
  education: number;
  experience: number;
  skills: number;
  languages: number;
  certifications: number;
  details: number;
  removed: number;
  corrected: number;
  adopted: number;
  preserved: { education: number; experience: number };
  skipped: { skills: number; education: number; experience: number; certifications: number };
};

export type ResumeUploadResult = ParsedResume & {
  file: StoredResume;
  /** The profile as saved after the upload. */
  profile: ProfileSetupData;
  applied: ResumeApplied;
};

// The resume file the server is keeping for this person.
export type StoredResume = {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  // Whether a scanner has cleared the file. Only a 'clean' file can be
  // downloaded; a 'pending' one is refused by the server until it is.
  scanStatus?: "clean" | "pending" | "infected" | "failed";
};

export type ResumeReviewField = "about" | "location" | "linkedin" | "portfolio" | "skills" | "languages" | "certifications";

export type ResumeReviewItem = {
  id: string;
  source: string;
  resumeImportId: string | null;
};

export type ResumeReviewEducation = ResumeReviewItem & {
  institution: string;
  level: string;
  degree: string | null;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
  grade: string | null;
};

export type ResumeReviewExperience = ResumeReviewItem & {
  organisation: string;
  title: string;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
};

export type ResumeReviewValue = {
  field: ResumeReviewField;
  label: string;
  value: unknown;
  reason: "legacy" | "earlier_resume";
  importId: string | null;
};

export type ResumeReviewData = {
  education: ResumeReviewEducation[];
  experience: ResumeReviewExperience[];
  fields: ResumeReviewValue[];
  skipped: { kind: string; values: unknown[]; total: number; truncated: boolean }[];
  truncated: { education: boolean; experience: boolean; fields: boolean };
};

export type ResumeReviewDecision = {
  action: "keep" | "discard";
  educationIds?: string[];
  experienceIds?: string[];
  fields?: ResumeReviewField[];
};

export type ResumeReviewResult = {
  review: ResumeReviewData;
  profile: ProfileSetupData;
  changed: { education: number; experience: number; fields: number };
};

export async function getResumeReview(): Promise<ResumeReviewData> {
  return request<ResumeReviewData>("GET", "/api/profile/resume/review");
}

export async function applyResumeReview(decision: ResumeReviewDecision): Promise<ResumeReviewResult> {
  const response = await request<{ review: ResumeReviewData; profile: unknown; changed: ResumeReviewResult["changed"] }>(
    "POST",
    "/api/profile/resume/review",
    decision.action === "discard" ? { ...decision, confirm: true } : decision,
  );
  return { ...response, profile: fromApi(response.profile) };
}

// Where the stored file is downloaded from (cookies authorise the request).
export const RESUME_DOWNLOAD_URL = `${API_BASE}/api/profile/resume/file`;

const RESUME_UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Uploads a PDF or .docx resume. The server keeps the file (replacing any
 * earlier one), reads it and saves what it contains to the person's profile,
 * then answers with the saved profile. `onUploaded` fires when the last byte
 * has been sent, which is when the server starts reading: the page switches
 * from "Uploading" to "Reading" at that moment, not on a timer.
 *
 * XMLHttpRequest, not fetch, because only it reports when the upload ends.
 */
export function uploadResume(
  file: File,
  options: { onUploaded?: () => void } = {},
): Promise<ResumeUploadResult> {
  const form = new FormData();
  form.append("resume", file);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let uploaded = false;
    const markUploaded = () => {
      if (uploaded) return;
      uploaded = true;
      options.onUploaded?.();
    };
    xhr.open("POST", `${API_BASE}/api/profile/resume`);
    xhr.withCredentials = true;
    xhr.timeout = RESUME_UPLOAD_TIMEOUT_MS;
    for (const [name, value] of Object.entries(authHeaders())) xhr.setRequestHeader(name, value);
    xhr.upload.onload = markUploaded;
    xhr.onerror = () => reject(new Error("We could not reach the server. Check your connection and try again."));
    xhr.ontimeout = () => reject(new Error("The upload took too long. Check your profile before trying again."));
    xhr.onabort = () => reject(new Error("The upload was cancelled. Please try again."));
    xhr.onload = () => {
      markUploaded();
      let data: any = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.file && data?.profile) {
        resolve({ ...data, profile: fromApi(data.profile) } as ResumeUploadResult);
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        reject(new Error("Your resume was read, but the profile could not be confirmed. Please try again."));
        return;
      }
      if (xhr.status === 503) {
        reject(new Error("Resume processing is temporarily unavailable. Please try again later."));
        return;
      }
      if (xhr.status >= 500) {
        reject(new Error("Your resume could not be saved to your profile. Please try again."));
        return;
      }
      const message = safeServerText(xhr.status, data?.message ?? data?.error);
      reject(new Error(message ?? fallbackMessage(xhr.status)));
    };
    xhr.send(form);
  });
}

export async function getStoredResume(): Promise<StoredResume | null> {
  const data = await request<{ file: StoredResume | null }>(
    "GET",
    "/api/profile/resume"
  );
  return data.file;
}

export async function deleteStoredResume(): Promise<void> {
  await request<null>("DELETE", "/api/profile/resume");
}
