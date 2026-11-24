export interface OtpProvider {
  readonly name: string;
  /** `name` fills the "Hi {{first_name}}," greeting; omitted -> a neutral one. */
  sendEmail(to: string, code: string, name?: string): Promise<void>;
  sendSms(to: string, code: string): Promise<void>;
}
