export interface OtpProvider {
  readonly name: string;
  sendEmail(to: string, code: string): Promise<void>;
  sendSms(to: string, code: string): Promise<void>;
}
