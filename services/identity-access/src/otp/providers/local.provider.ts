import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

import { OtpProvider } from '../otp-provider.interface';

@Injectable()
export class LocalOtpProvider implements OtpProvider {
  readonly name = 'local';
  private readonly logger = new Logger(LocalOtpProvider.name);
  private transporter?: Transporter;

  constructor(private readonly configService: ConfigService) {}

  private getTransporter(): Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: this.configService.get<string>('MAILHOG_SMTP_HOST', 'localhost'),
        port: this.configService.get<number>('MAILHOG_SMTP_PORT', 1025),
        secure: false,
        tls: { rejectUnauthorized: false },
      });
    }
    return this.transporter;
  }

  async sendEmail(to: string, code: string): Promise<void> {
    await this.getTransporter().sendMail({
      from: '"IIHUB Verification" <no-reply@localhost>',
      to,
      subject: `Your IIHUB verification code is ${code}`,
      text: `Your verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this, ignore this email.`,
      html: `<p>Your verification code is <b>${code}</b></p><p>It expires in <b>10 minutes</b>.</p>`,
    });
  }

  async sendSms(to: string, code: string): Promise<void> {
    // OTP_PROVIDER=local: the SMS code is printed to the API log (M2-3-05 DO #3)
    this.logger.log(`SMS OTP to ${to}: ${code}`);
  }
}
