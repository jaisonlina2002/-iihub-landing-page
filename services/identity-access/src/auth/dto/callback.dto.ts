import { IsNotEmpty, IsString } from 'class-validator';

export class CallbackDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  state!: string;
}