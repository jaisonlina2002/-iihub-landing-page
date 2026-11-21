import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { inlineImagesFor } from '../../../../libs/mail/inline-images';
import { renderOtpEmail } from '../../../../libs/mail/email-templates';
import { OtpProvider } from '../otp-provider.interface';
import { OTP_POLICY } from '../otp.constants';

/**
 * Zoho CPaaS (formerly ZeptoMail) provider.
 *
 * Email: POST {CPASS_API_URL}/v1.1/email with the HTML built in code (mail/email-templates.ts)
 *   and the logo/icons as inline_images (File Cache keys from CPASS_INLINE_IMAGES).
 *   Auth: Authorization: Zoho-enczapikey {CPASS_CLIENT_SECRET},
 *   from = {CPASS_FROM_ADDRESS} (verified domain).
 * SMS: POST {CPASS_API_URL}/v1.1/sms - enabled only when CPASS_SMS_ENABLED=true
 *   (sender/template approval tracked in M2-3-08 / M2-3-13).
 */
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
    const from = {
      address: this.fromAddress,
      name: 'I2HUB Verification',
    };
    // The HTML lives in the code (mail/email-html.generated.ts), not in the CPaaS console, because the
    // template endpoint cannot carry inline pictures and the direct endpoint can.
    const email = renderOtpEmail({
      firstName: userName,
      code,
      expiryMinutes: Math.round(OTP_POLICY.EXPIRY_SECONDS / 60),
    });
    const { images, missing } = inlineImagesFor(email.html, this.configService);
    if (missing.length > 0) {
      this.logger.warn(`CPaaS email: no inline image key for ${missing.join(', ')}`);
    }
    const url = `${this.baseUrl}/v1.1/email`;
    const payload = {
      from,
      to: [{ email_address: { address: to } }],
      subject: email.subject,
      htmlbody: email.html,
      textbody: email.text,
      ...(images.length > 0 ? { inline_images: images } : {}),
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
