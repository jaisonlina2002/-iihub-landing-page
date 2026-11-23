import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * The Apply tab on a job or internship opening: the applicant's details go
 * straight into the author's notification, so every field is plain text with
 * a hard length cap (the notification body column holds 1000 characters).
 */
export class ApplyWithDetailsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  qualification?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  experience?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message!: string;
}
