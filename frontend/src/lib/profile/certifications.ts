import type { Certification } from '../api/profileSetup';

/** A blank row for the certifications list. */
export const emptyCertification = (): Certification => ({ name: '', issuer: '', year: '', credentialUrl: '' });
