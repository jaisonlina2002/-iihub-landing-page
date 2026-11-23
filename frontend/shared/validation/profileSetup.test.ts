import {
  MAX_SKILLS,
  MAX_LANGUAGES,
  MAX_ABOUT,
  validateUsername,
  canAddSkill,
  canAddLanguage,
  isAboutWithinLimit,
  isValidUrl,
} from "@shared/validation/profileSetup";

describe("username validation", () => {
  it("accepts empty (all fields optional)", () => {
    expect(validateUsername("")).toBeNull();
  });
  it("accepts a valid username", () => {
    expect(validateUsername("aakash_1")).toBeNull();
    expect(validateUsername("a.b_c9")).toBeNull();
  });
  it("rejects too short", () => {
    expect(validateUsername("ab")).not.toBeNull();
  });
  it("rejects starting with a number", () => {
    expect(validateUsername("1abc")).not.toBeNull();
  });
  it("rejects capital letters and special characters", () => {
    expect(validateUsername("Aakash")).not.toBeNull();
    expect(validateUsername("aa$kash")).not.toBeNull();
  });
  it("rejects more than 30 characters", () => {
    expect(validateUsername("a".repeat(31))).not.toBeNull();
    expect(validateUsername("a".repeat(30))).toBeNull();
  });
});

describe("limits", () => {
  it("allows up to 30 skills and blocks the 31st", () => {
    const skills = Array.from(
      { length: MAX_SKILLS - 1 },
      (_, i) => `skill${i}`
    );
    expect(canAddSkill(skills, "last").ok).toBe(true);
    const full = [...skills, "last"];
    expect(canAddSkill(full, "extra")).toEqual({ ok: false, reason: "limit" });
  });
  it("blocks duplicate skills (case-insensitive)", () => {
    expect(canAddSkill(["React"], "react")).toEqual({
      ok: false,
      reason: "duplicate",
    });
  });
  it("blocks empty skills", () => {
    expect(canAddSkill([], "   ")).toEqual({ ok: false, reason: "empty" });
  });
  it("allows up to 15 languages", () => {
    expect(canAddLanguage(MAX_LANGUAGES - 1)).toBe(true);
    expect(canAddLanguage(MAX_LANGUAGES)).toBe(false);
  });
  it("limits bio to 3000 characters", () => {
    expect(isAboutWithinLimit("a".repeat(MAX_ABOUT))).toBe(true);
    expect(isAboutWithinLimit("a".repeat(MAX_ABOUT + 1))).toBe(false);
  });
});

describe("link validation", () => {
  it("validates URLs", () => {
    expect(isValidUrl("https://linkedin.com/in/aakash")).toBe(true);
    expect(isValidUrl("linkedin.com/in/aakash")).toBe(false);
    expect(isValidUrl("javascript:alert(1)")).toBe(false);
  });
});
