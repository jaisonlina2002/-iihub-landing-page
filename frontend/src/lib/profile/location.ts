const EMAIL = /[^\s|,;]+@[^\s|,;]+\.[a-z]{2,}/i;
// Seven or more digits, allowing spaces, dashes, dots and brackets between them (+91 98765 43210).
const PHONE = /\+?\d[\d\s().-]{6,}\d/;
const CONTACT_LABEL = /^\s*(e-?mail|mail|phone|mobile|mob|tel|contact)\s*[:\-–]/i;

/**
 * A location as the profile card shows it: the place only.
 *
 * Résumé autofill can save a whole contact line as the location
 * ("Chennai, India | Email: asha@example.com | +91 98765 43210"). The card
 * shows only the place parts: any part holding an email address, a phone
 * number or a contact label ("Email:", "Phone:") is left out. The saved value
 * is not changed. A missing comma space ("Trichy,TamilNadu") is tidied.
 */
export function displayLocation(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .split(/\s*[|;•·]\s*|\n+/)
    .map((part) => part.trim())
    .filter((part) => part !== "" && !EMAIL.test(part) && !PHONE.test(part) && !CONTACT_LABEL.test(part))
    .join(", ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(,\s*)+$/, "")
    .trim();
}
