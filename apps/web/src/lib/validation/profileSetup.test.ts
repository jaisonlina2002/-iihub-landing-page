import {
  MAX_SKILLS,
  MAX_LANGUAGES,
  MAX_ABOUT,
  getVisibleBlocks,
  hasBackgroundStep,
  getNextStep,
  getPrevStep,
  validateUsername,
  canAddSkill,
  canAddLanguage,
  isAboutWithinLimit,
  isValidYearRange,
  validateExperienceEnd,
  isValidUrl,
} from "./profileSetup";

describe("persona-based rendering", () => {
  it("Student shows education only", () => {
    expect(getVisibleBlocks(["Student"])).toEqual({
      education: true,
      experience: false,
    });
  });
  it("Researcher shows both", () => {
    expect(getVisibleBlocks(["Researcher"])).toEqual({
      education: true,
      experience: true,
    });
  });
  it("Employee shows experience only", () => {
    expect(getVisibleBlocks(["Employee"])).toEqual({
      education: false,
      experience: true,
    });
  });
  it("Mentor shows experience only", () => {
    expect(getVisibleBlocks(["Mentor"])).toEqual({
      education: false,
      experience: true,
    });
  });
  it("Freelancer shows experience only", () => {
    expect(getVisibleBlocks(["Freelancer"])).toEqual({
      education: false,
      experience: true,
    });
  });
  it("Student + Employee shows both", () => {
    expect(getVisibleBlocks(["Student", "Employee"])).toEqual({
      education: true,
      experience: true,
    });
  });
  it("no persona shows nothing", () => {
    expect(getVisibleBlocks([])).toEqual({
      education: false,
      experience: false,
    });
    expect(hasBackgroundStep([])).toBe(false);
  });
  it("deselecting a persona hides its block", () => {
    expect(getVisibleBlocks(["Student", "Employee"]).education).toBe(true);
    expect(getVisibleBlocks(["Employee"]).education).toBe(false);
  });
});

describe("step navigation", () => {
  it("goes 1 -> 2 when a persona is selected", () => {
    expect(getNextStep(1, ["Student"])).toBe(2);
  });
  it("skips step 2 when no persona is selected", () => {
    expect(getNextStep(1, [])).toBe(3);
    expect(getPrevStep(3, [])).toBe(1);
  });
  it("goes back 3 -> 2 when a persona is selected", () => {
    expect(getPrevStep(3, ["Mentor"])).toBe(2);
  });
  it("never goes outside 1..3", () => {
    expect(getNextStep(3, ["Student"])).toBe(3);
    expect(getPrevStep(1, ["Student"])).toBe(1);
  });
});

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

describe("step 2 and 3 validation", () => {
  it("end year before start year is invalid", () => {
    expect(isValidYearRange("2022", "2020")).toBe(false);
    expect(isValidYearRange("2020", "2022")).toBe(true);
    expect(isValidYearRange("", "2020")).toBe(true);
  });
  it("experience end accepts year or 'now'", () => {
    expect(validateExperienceEnd("now", "2020")).toBeNull();
    expect(validateExperienceEnd("2024", "2020")).toBeNull();
    expect(validateExperienceEnd("", "2020")).toBeNull();
  });
  it("experience end rejects bad values", () => {
    expect(validateExperienceEnd("abc", "")).not.toBeNull();
    expect(validateExperienceEnd("2019", "2020")).not.toBeNull();
  });
  it("validates URLs", () => {
    expect(isValidUrl("https://linkedin.com/in/aakash")).toBe(true);
    expect(isValidUrl("linkedin.com/in/aakash")).toBe(false);
    expect(isValidUrl("javascript:alert(1)")).toBe(false);
  });
});