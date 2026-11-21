/**
 * PST-02 contract types (docs/api/M2-5-PST-02-api-contract.md).
 * Key everything on `id` — the database CHECK constraint guarantees these
 * codes; labels are display-only and may change.
 */

export type PostTypeCode =
  | 'ug_stem_project' | 'pg_project' | 'thesis' | 'research_paper'
  | 'startup_idea' | 'startup_venture' | 'problem_statement' | 'event'
  | 'internship_opening' | 'job_opening' | 'freelance_gig'
  | 'mentor_opportunity' | 'hackathon' | 'challenge_competition'
  | 'funding_opportunity' | 'lab_resource';

export type PostDomainId =
  | 'academic_research' | 'ventures_innovation'
  | 'talent_opportunities' | 'ecosystem_enablement';

export interface PostType {
  id: PostTypeCode;
  label: string;
  domain: PostDomainId;
}

export interface PostDomain {
  id: PostDomainId;
  label: string;
  blurb: string;
}

export interface PostCatalog {
  types: PostType[];
  domains: PostDomain[];
}

export type AccountType = 'individual' | 'organization' | 'institution';

export interface CreditCheckResponse {
  accountType: AccountType;
  balance: number;
  canPublish: boolean;
  reason: 'INSUFFICIENT_CREDITS' | null;
}