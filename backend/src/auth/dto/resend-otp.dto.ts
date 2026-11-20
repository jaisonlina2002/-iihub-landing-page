import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

import { normaliseEmail } from './register.dto';

export class ResendOtpDto {
  // Normalised like RegisterDto.email so the code is found under the same key.
  @Transform(normaliseEmail)
  @IsString()
  @IsNotEmpty()
  identifier!: string;
}
