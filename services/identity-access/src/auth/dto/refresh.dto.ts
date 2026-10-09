import { IsOptional, IsString } from 'class-validator';

export class RefreshDto {
  /**
   * Optional: the browser flow sends no body and relies on the httpOnly
   * refresh cookie; Bearer clients send the token here. The controller
   * answers 401 when neither is present.
   */
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
