/* eslint-disable @typescript-eslint/no-explicit-any */
// Integration layer for the profile-setup flow (M2-4-05 backend, real API).
//
//   GET  /api/profile/setup
//   PUT  /api/profile/setup/step-1 | step-2 | step-3
//   GET  /api/profile/username-available?username=x
//
// The form uses display values ("Student", "Higher secondary", "College-only").
// This file maps them to API values ("student", "higher_secondary",
// "college_only"). The API rejects unknown keys with 400, so only the exact
// keys from the contract are sent.

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

// ---------- Types used by the page ----------

export type ProfileVisibility = "Public" | "College-only" | "Restricted";

export type ProfileStep1Payload = {
  username?: string;
  location?: string;
  about?: string;
  /** A small image data URL or https link; "" removes the picture. */
  avatarUrl?: string;
  personas: string[];
};

export type ProfileStep2Payload = {
  education?: {
    institution?: string;
    level?: string;
    degree?: string;
    startYear?: number;
    endYear?: number;
    grade?: string;
  };
  experience?: {
    organisation?: string;
    jobTitle?: string;
    startYear?: number;
    endYear?: string; // 4-digit year or "now"
  };
};

export type ProfileStep3Payload = {
  skills: string[];
  languages: { name: string; level: string }[];
  linkedin?: string;
  portfolio?: string;
  visibility: ProfileVisibility | string;
};

// The saved setup, in the same display format the form uses.
export type ProfileSetupData = {
  username: string;
  location: string;
  about: string;
  avatarUrl: string;
  personas: string[];
  education: {
    institution: string;
    level: string;
    degree: string;
    startYear: string;
    endYear: string;
    grade: string;
  } | null;
  experience: {
    organisation: string;
    jobTitle: string;
    startYear: string;
    endYear: string;
  } | null;
  skills: string[];
  languages: { name: string; level: string }[];
  linkedin: string;
  portfolio: string;
  visibility: string;
};

// ---------- Request helper ----------

// If your project keeps the access token somewhere (see client.ts), return
// { Authorization: `Bearer ${token}` } here. Cookies (i2hub_at) are also
// sent because of credentials: "include".
function authHeaders(): Record<string, string> {
  return {};
}

function fallbackMessage(status: number): string {
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 409) return "This username is already taken.";
  if (status === 429)
    return "You can change your username only once every 30 days.";
  if (status === 400) return "Some details are not valid. Please check them.";
  return "Something went wrong. Please try again.";
}

async function request<T>(
  method: "GET" | "PUT",
  path: string,
  body?: object
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...authHeaders() },
      credentials: "include",
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection.");
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // response had no JSON body
  }

  if (!res.ok) {
    // Show the server's own message (409 username taken, 429 cooldown, ...)
    const raw = data?.message ?? data?.error;
    const message = Array.isArray(raw) ? raw.join(", ") : raw;
    throw new Error(
      typeof message === "string" && message
        ? message
        : fallbackMessage(res.status)
    );
  }

  return data as T;
}

// ---------- Value mapping: form -> API ----------

const toApiPersona = (p: string) => p.trim().toLowerCase();

// "Higher secondary" -> "higher_secondary"
const toApiLevel = (level: string) =>
  level.trim().toLowerCase().replace(/[\s-]+/g, "_");

// "College-only" -> "college_only"
const toApiVisibility = (v: string) =>
  v.trim().toLowerCase().replace(/[\s-]+/g, "_");

function mapStep1(p: ProfileStep1Payload) {
  return {
    username: p.username,
    location: p.location,
    about: p.about,
    avatarUrl: p.avatarUrl,
    personas: p.personas.map(toApiPersona),
  };
}

function mapStep2(p: ProfileStep2Payload) {
  const body: Record<string, unknown> = {};

  // Single object -> array with one element. Hidden block = key not sent.
  if (p.education && p.education.institution && p.education.level) {
    body.education = [
      {
        institution: p.education.institution,
        level: toApiLevel(p.education.level),
        degree: p.education.degree,
        startYear: p.education.startYear,
        endYear: p.education.endYear,
        grade: p.education.grade,
      },
    ];
  }

  if (p.experience && p.experience.organisation && p.experience.jobTitle) {
    const end = (p.experience.endYear ?? "").trim().toLowerCase();
    body.experience = [
      {
        organisation: p.experience.organisation,
        title: p.experience.jobTitle, // jobTitle -> title
        startYear: p.experience.startYear,
        // endYear "now" (or empty) = current role -> omit the field
        endYear: end === "" || end === "now" ? undefined : Number(end),
      },
    ];
  }

  return body;
}

function mapStep3(p: ProfileStep3Payload) {
  return {
    skills: p.skills,
    languages: p.languages,
    linkedin: p.linkedin,
    portfolio: p.portfolio,
    visibility: toApiVisibility(p.visibility),
  };
}

// ---------- Value mapping: API -> form ----------

const capitalise = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

const fromApiPersona = (p: string) => capitalise(String(p).toLowerCase());

// "higher_secondary" -> "Higher secondary"
const fromApiLevel = (level: string) =>
  capitalise(String(level).replace(/_/g, " "));

const VISIBILITY_LABELS: Record<string, string> = {
  public: "Public",
  college_only: "College-only",
  restricted: "Restricted",
};

const str = (v: unknown) =>
  v === undefined || v === null ? "" : String(v);

function fromApi(response: any): ProfileSetupData {
  // Works whether the API returns the setup directly or inside "setup".
  const raw = response?.setup ?? response ?? {};
  const edu = Array.isArray(raw.education) ? raw.education[0] : null;
  const exp = Array.isArray(raw.experience) ? raw.experience[0] : null;

  return {
    username: str(raw.username),
    location: str(raw.location),
    about: str(raw.about),
    avatarUrl: str(raw.avatarUrl),
    personas: Array.isArray(raw.personas)
      ? raw.personas.map(fromApiPersona)
      : [],
    education: edu
      ? {
          institution: str(edu.institution),
          level: edu.level ? fromApiLevel(edu.level) : "",
          degree: str(edu.degree),
          startYear: str(edu.startYear),
          endYear: str(edu.endYear),
          grade: str(edu.grade),
        }
      : null,
    experience: exp
      ? {
          organisation: str(exp.organisation),
          jobTitle: str(exp.title), // title -> jobTitle
          startYear: str(exp.startYear),
          // no endYear = current role
          endYear:
            exp.endYear === undefined || exp.endYear === null
              ? "now"
              : str(exp.endYear),
        }
      : null,
    skills: Array.isArray(raw.skills) ? raw.skills.map(String) : [],
    languages: Array.isArray(raw.languages)
      ? raw.languages.map((l: any) => ({
          name: str(l?.name),
          level: str(l?.level) || "Conversational",
        }))
      : [],
    linkedin: str(raw.linkedin),
    portfolio: str(raw.portfolio),
    visibility:
      VISIBILITY_LABELS[str(raw.visibility).toLowerCase()] ?? "Public",
  };
}

// ---------- Public functions ----------

// Loads the saved setup so the form can show it after a reload.
export async function getProfileSetup(): Promise<ProfileSetupData> {
  const response = await request<any>("GET", "/api/profile/setup");
  return fromApi(response);
}

// Saves one step. Every PUT returns the full saved setup, so the page
// reloads its state from the returned value.
export async function saveProfileStep(
  step: 1 | 2 | 3,
  payload: object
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
    body
  );
  return fromApi(response);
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