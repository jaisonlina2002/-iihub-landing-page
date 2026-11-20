import { Transform, Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';

import { HOW_MET_KINDS, HOW_MET_OTHER_MAX, type HowMetKind } from '../how-met';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** The sender's answer to "How do you know them?". */
export class HowMetDto {
  @IsIn(HOW_MET_KINDS as unknown as string[])
  kind!: HowMetKind;

  @IsOptional()
  @IsUUID()
  placeId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  placeName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(HOW_MET_OTHER_MAX)
  other?: string;
}

/** POST /api/relationships/request/:userId body. Empty is allowed: the step is optional. */
export class ConnectionRequestDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => HowMetDto)
  howMet?: HowMetDto;
}
