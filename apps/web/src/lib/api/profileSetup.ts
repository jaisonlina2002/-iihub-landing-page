// Integration layer for the profile-setup flow.
// Backend endpoints (M2-4-05) are in progress, so USE_MOCK is true.
// When they are ready: set USE_MOCK = false and connect the real calls
// (see auth.ts in this folder for the existing postJson pattern).

export type ProfileVisibility = "Public" | "College-only" | "Restricted";

export type ProfileStep1Payload = {
  username?: string;
  location?: string;
  about?: string;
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

export type SaveResponse = { ok: boolean };

const USE_MOCK = true;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function saveProfileStep(
  step: 1 | 2 | 3,
  payload: object
): Promise<SaveResponse> {
  if (USE_MOCK) {
    await wait(300);
    console.log("[mock] save step", step, payload);
    return { ok: true };
  }
  // TODO (M2-4-05): call the real endpoint here.
  throw new Error("Profile-setup API is not connected yet");
}

export async function checkUsername(
  username: string
): Promise<{ available: boolean }> {
  if (USE_MOCK) {
    await wait(400);
    return { available: username !== "admin" && username !== "test" };
  }
  // TODO (M2-4-05): call the real username-check endpoint here.
  throw new Error("Username-check API is not connected yet");
}