/**
 * The two organisation account types the platform distinguishes today
 * (`users.account_type`). Companies are `organization`; institutions are
 * `institution`. Nothing else may branch on this value.
 */
export type OrgKind = 'organization' | 'institution';

export const isOrgKind = (value: unknown): value is OrgKind =>
  value === 'organization' || value === 'institution';
