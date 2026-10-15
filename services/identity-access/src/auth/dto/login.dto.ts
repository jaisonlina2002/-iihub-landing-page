import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

import { normaliseEmail } from './register.dto';

export class LoginDto {
  // Same normalisation as sign-up: the address is stored lower-cased, so
  // Asha@Gmail.com must find asha@gmail.com (users.email is case-sensitive).
  @Transform(normaliseEmail)
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}