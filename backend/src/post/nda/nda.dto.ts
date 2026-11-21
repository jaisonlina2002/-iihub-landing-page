import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { NDA_INBOX_LIMIT_MAX, NDA_STATUSES } from './nda.policy';

/** POST /api/feed/:postId/nda */
export class SignNdaDto {
  /** The full name typed on the signature line. */
  @IsString()
  @MaxLength(200)
  signature!: string;
}

/** GET /api/nda/requests */
export class NdaInboxQueryDto {
  @IsOptional()
  @IsIn(NDA_STATUSES as unknown as string[], { message: `status must be one of: ${NDA_STATUSES.join(', ')}` })
  status?: (typeof NDA_STATUSES)[number];

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(NDA_INBOX_LIMIT_MAX)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}
