/**
 * The version of the Privacy Policy and the Terms (one date for both). It is the
 * same value the identity service records when someone accepts them
 * (TERMS_VERSION in registration.constants), so change both together.
 */
export const LEGAL_VERSION = '2026-11-08';
export const LEGAL_EFFECTIVE = '8 November 2026';
export const LEGAL_VERSION_LINE = `Version ${LEGAL_VERSION} · Effective ${LEGAL_EFFECTIVE}`;

/**
 * Who people write to. These come from the environment so the company can set
 * them without a code change; nothing here is invented. Until they are set, the
 * pages say the details are being finalised rather than showing a made-up name.
 *
 *   NEXT_PUBLIC_LEGAL_ENTITY       the legal name of the company that runs I2HUB
 *   NEXT_PUBLIC_LEGAL_ADDRESS      its registered address
 *   NEXT_PUBLIC_GRIEVANCE_OFFICER  the name of the Grievance Officer (resident in India)
 *   NEXT_PUBLIC_GRIEVANCE_EMAIL    where complaints and rights requests are sent
 */
export const LEGAL_CONTACT = {
  entity: process.env.NEXT_PUBLIC_LEGAL_ENTITY?.trim() || 'Indian Innovators Hub (I2HUB)',
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS?.trim() || '',
  officer: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER?.trim() || '',
  email: process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL?.trim() || '',
};

/** The Grievance Officer's details in one paragraph, or a plain note when they are not set yet. */
export function grievanceContactText(): string {
  const { officer, email, address } = LEGAL_CONTACT;
  if (!officer && !email) {
    return 'The name and email address of our Grievance Officer are being finalised and will be published on this page.';
  }
  return [officer ? `Grievance Officer: ${officer}` : null, email ? `Email: ${email}` : null, address ? `Address: ${address}` : null].filter(Boolean).join('. ') + '.';
}
