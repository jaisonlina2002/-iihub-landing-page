import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { inlineImagesFor } from './inline-images';

/** Thrown when no mail provider is set up: the worker leaves the email waiting instead of failing it. */
export class MailNotConfiguredError extends Error {
  constructor() {
    super('Mail provider is not configured');
  }
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Sends one email through Zoho CPaaS (ZeptoMail), the provider the sign-in codes
 * already use: POST {CPASS_API_URL}/v1.1/email with the inline body. It is only
 * ever called by the outbox worker, never inside a person's request.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('CPASS_API_URL') && this.config.get<string>('CPASS_CLIENT_SECRET'));
  }

  private get baseUrl(): string {
    const trimmed = (this.config.get<string>('CPASS_API_URL') ?? '').replace(/\/+$/, '');
    return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  }

  private get authHeader(): string {
    const key = this.config.get<string>('CPASS_CLIENT_SECRET', '');
    return key.startsWith('Zoho-') ? key : `Zoho-enczapikey ${key}`;
  }

  private get fromAddress(): string {
    return this.config.get<string>('MAIL_FROM_ADDRESS') ?? this.config.get<string>('CPASS_FROM_ADDRESS') ?? `no-reply@${this.config.get<string>('CPASS_DOMAIN', 'i2hub.in')}`;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.isConfigured()) throw new MailNotConfiguredError();
    const { images, missing } = inlineImagesFor(message.html, this.config);
    if (missing.length > 0) this.logger.warn(`mail.send.inline-images-missing cids=${missing.join(',')}`);
    const response = await fetch(`${this.baseUrl}/v1.1/email`, {
      method: 'POST',
      headers: { Authorization: this.authHeader, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        from: { address: this.fromAddress, name: this.config.get<string>('MAIL_FROM_NAME', 'I2HUB') },
        to: [{ email_address: { address: message.to } }],
        subject: message.subject,
        htmlbody: message.html,
        textbody: message.text,
        ...(images.length > 0 ? { inline_images: images } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 200);
      this.logger.warn(`mail.send.failed status=${response.status}`);
      throw new Error(`Mail provider answered ${response.status} ${detail}`);
    }
  }
}
