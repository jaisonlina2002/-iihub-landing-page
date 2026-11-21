"use client";

import { useEffect, useState } from "react";

import { PrivacyError, getPrivacy, savePrivacy } from "@/features/profile/api/privacy";
import { DEFAULT_PRIVACY, validatePrivacy, type PrivacyValues } from "@/features/profile/privacy";
import { displayMessage } from "@/shared/api-client/user-message";

/**
 * Loads, edits and saves the person's privacy settings. Shared by the screens
 * that show them (My account and Settings), so the load, the validation and the
 * save behave the same on both.
 */
export function usePrivacySettings() {
  const [values, setValues] = useState<PrivacyValues>(DEFAULT_PRIVACY);
  const [saved, setSaved] = useState<PrivacyValues | null>(null);
  const [loadError, setLoadError] = useState<PrivacyError | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPrivacy()
      .then((data) => {
        if (cancelled) return;
        setValues(data);
        setSaved(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof PrivacyError
              ? error
              : new PrivacyError("Something went wrong. Please try again."),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function change(partial: Partial<PrivacyValues>) {
    setValues((current) => ({ ...current, ...partial }));
    setFieldError(null);
    setSaveError(null);
    setJustSaved(false);
  }

  async function save() {
    const problem = validatePrivacy(values);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const next = await savePrivacy(values);
      setValues(next);
      setSaved(next);
      setJustSaved(true);
    } catch (error) {
      setSaveError(displayMessage(error, "Something went wrong. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return {
    values,
    saved,
    loadError,
    fieldError,
    saveError,
    saving,
    justSaved,
    changed: saved !== null && JSON.stringify(values) !== JSON.stringify(saved),
    change,
    save,
  };
}
