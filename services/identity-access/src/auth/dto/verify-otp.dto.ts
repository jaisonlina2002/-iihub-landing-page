import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Length } from 'class-validator';

import { normaliseEmail } from './register.dto';

export class VerifyOtpDto {
  // Normalised like RegisterDto.email so the code is found under the same key.
  @Transform(normaliseEmail)
  @IsString()
  @IsNotEmpty()
  identifier!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;
}
