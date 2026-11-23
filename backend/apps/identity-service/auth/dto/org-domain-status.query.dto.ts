import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength } from 'class-validator';

const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** GET /api/auth/org/domain-status?domain=acme.com */
export class OrgDomainStatusQueryDto {
  @Transform(trimLower)
  @IsString()
  @MaxLength(150)
  @Matches(/^(?=.{3,150}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/, {
    message: 'domain must be a valid domain name',
  })
  domain!: string;
}
