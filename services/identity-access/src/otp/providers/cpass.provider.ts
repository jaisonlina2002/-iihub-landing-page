import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { OtpProvider } from '../otp-provider.interface';
import { OTP_POLICY } from '../otp.constants';

/**
 * Zoho CPaaS (formerly ZeptoMail) provider.
 *
 * Email: POST {CPASS_API_URL}/v1.1/email/template when CPASS_EMAIL_TEMPLATE_KEY
 *   is set (template lives in the CPaaS console; we only send merge vars) or
 *   {CPASS_API_URL}/v1.1/email with inline htmlbody as fallback.
 *   Auth: Authorization: Zoho-enczapikey {CPASS_CLIENT_SECRET},
 *   from = {CPASS_FROM_ADDRESS} (verified domain).
 * SMS: POST {CPASS_API_URL}/v1.1/sms - enabled only when CPASS_SMS_ENABLED=true
 *   (sender/template approval tracked in M2-3-08 / M2-3-13).
 */
const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

@Injectable()
export class CpassOtpProvider implements OtpProvider {
  readonly name = 'cpass';
  private readonly logger = new Logger(CpassOtpProvider.name);

  constructor(private readonly configService: ConfigService) {}

  private get baseUrl(): string {
    const host = this.configService.get<string>('CPASS_API_URL', '');
    const trimmed = host.replace(/\/+$/, '');
    // Console hands back a bare host (cpaas.zoho.in) - fetch needs a scheme
    return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  }

  private get authHeader(): string {
    const apiKey = this.configService.get<string>('CPASS_CLIENT_SECRET', '');
    // Console may hand back either the bare key or a full "Zoho-enczapikey ..." value
    return apiKey.startsWith('Zoho-')
      ? apiKey
      : `Zoho-enczapikey ${apiKey}`;
  }

  private get fromAddress(): string {
    return (
      this.configService.get<string>('CPASS_FROM_ADDRESS') ??
      `no-reply@${this.configService.get<string>('CPASS_DOMAIN', 'i2hub.in')}`
    );
  }

  async sendEmail(to: string, code: string, name?: string): Promise<void> {
    // The template reads {{first_name}}; never send it empty or the greeting
    // would render as "Hi ,". Also strip anything that is not a plain name.
    const userName = name?.replace(/[<>]/g, '').trim() || 'there';
    const templateKey = this.configService.get<string>(
      'CPASS_EMAIL_TEMPLATE_KEY',
    );
    const from = {
      address: this.fromAddress,
      name: 'I2HUB Verification',
    };
    const recipients = [{ email_address: { address: to } }];

    // Template saved in the CPaaS console: reference it by key and send only
    // merge variables - subject and body stay editable without a deploy.
    const url = templateKey
      ? `${this.baseUrl}/v1.1/email/template`
      : `${this.baseUrl}/v1.1/email`;
    const payload = templateKey
      ? {
          template_key: templateKey,
          from,
          to: recipients,
          merge_info: {
            code,
            first_name: userName,
            expiry_minutes: `${Math.round(OTP_POLICY.EXPIRY_SECONDS / 60)}`,
          },
        }
      : {
          from,
          to: recipients,
          subject: `Your I2HUB verification code is ${code}`,
          htmlbody: `<p>Hi ${escapeHtml(userName)},</p><p>Your verification code is <b>${code}</b></p><p>It expires in <b>10 minutes</b>.</p>`,
        };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`CPaaS email send failed: ${response.status} ${body}`);
      throw new Error('Otp delivery failed');
    }

    const accepted = await response.text();
    this.logger.log(`CPaaS email accepted (${response.status}) to ${to}: ${accepted.slice(0, 200)}`);
  }

  async sendSms(to: string, code: string): Promise<void> {
    if (this.configService.get<string>('CPASS_SMS_ENABLED') !== 'true') {
      return;
    }

    const senderKey = this.configService.get<string>('CPASS_SMS_SENDER_KEY');
    const templateKey = this.configService.get<string>(
      'CPASS_SMS_TEMPLATE_KEY',
    );

    if (!senderKey || !templateKey) {
      this.logger.warn(
        'CPASS_SMS_ENABLED=true but sender/template keys missing (M2-3-08/M2-3-13) - SMS skipped',
      );
      return;
    }

    const response = await fetch(`${this.baseUrl}/v1.1/sms`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender_key: senderKey,
        template_key: templateKey,
        to: [{ mobile_no: to }],
        merge_info: { code },
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      this.logger.error(`CPaaS SMS send failed: ${response.status} ${body}`);
      throw new Error('Otp delivery failed');
    }
  }
}
