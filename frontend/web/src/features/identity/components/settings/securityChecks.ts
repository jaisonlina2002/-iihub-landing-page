import { EyeOff, Mail, Smartphone, type LucideIcon } from "lucide-react";

import type { AccountDetails } from "@/features/identity/api/account";
import type { PrivacyValues } from "@/features/profile/privacy";

/** The security checklist behind the meter in the Password & Security card. */
export type SecurityCheck = { done: boolean; label: string; hint: string; Icon: LucideIcon };

/**
 * `undefined` until both the account and the saved privacy settings have
 * loaded, so the meter never shows "not done" for what simply has not arrived.
 * The privacy check uses what is saved, not unsaved edits on the page.
 */
export function securityChecks(details: AccountDetails | null, saved: PrivacyValues | null): SecurityCheck[] | undefined {
  if (!details || !saved) return undefined;
  return [
    { done: details.emailVerified, label: "Email verified", hint: "Confirm your email so we can reach you and reset your password.", Icon: Mail },
    { done: Boolean(details.phone && details.phoneVerified), label: "Mobile verified", hint: "Add and confirm a mobile number in Account details.", Icon: Smartphone },
    { done: saved.hideContactInfo, label: "Contact details hidden", hint: "Turn on Hide contact info in Privacy & Visibility.", Icon: EyeOff },
  ];
}
