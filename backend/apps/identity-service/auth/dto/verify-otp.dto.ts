import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Length } from 'class-validator';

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

  /**
   * "Remember this device" ticked on the sign-in form. Only honoured once the
   * code above is correct, so sending it can never skip anything by itself.
   */
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
