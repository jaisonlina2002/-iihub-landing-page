import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import {
  ORG_IMAGE_LIMITS,
  ORG_IMAGE_PATTERN,
  ORG_PROFILE_MESSAGES,
} from '../organisation.constants';

const emptyToNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

/** PUT /api/org/profile/logo. An empty value (or null) removes the logo. */
export class OrganisationLogoDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString({ message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  @MaxLength(ORG_IMAGE_LIMITS.LOGO_MAX_CHARS, { message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  @Matches(ORG_IMAGE_PATTERN, { message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  image?: string | null;
}

/** PUT /api/org/profile/cover. An empty value (or null) removes the cover. */
export class OrganisationCoverDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString({ message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  @MaxLength(ORG_IMAGE_LIMITS.COVER_MAX_CHARS, { message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  @Matches(ORG_IMAGE_PATTERN, { message: ORG_PROFILE_MESSAGES.IMAGE_FORMAT })
  image?: string | null;
}
