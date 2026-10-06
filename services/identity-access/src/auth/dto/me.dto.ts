import { IsOptional, IsString } from 'class-validator';

export class MeDto {
  @IsOptional()
  @IsString()
  sessionId?: string;
}