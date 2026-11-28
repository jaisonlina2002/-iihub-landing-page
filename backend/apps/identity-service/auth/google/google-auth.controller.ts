import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';

import { parseCookies, clearCookie, serializeCookie, DEVICE_COOKIE } from '../session/cookie.util';
import { Public } from '../session/session.decorators';
import { sessionCookies } from '../session/session-cookies';
import { GoogleConfirmDto } from './dto/google-confirm.dto';
import { GoogleAuthService } from './google-auth.service';
import {
  GOOGLE_COOKIE_PATH,
  GOOGLE_PENDING_COOKIE,
  GOOGLE_PENDING_TTL_SECONDS,
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_TTL_SECONDS,
  type GoogleFailureReason,
} from './google.constants';

const one = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;

/**
 * M2-4-07: the browser-facing half of Google sign-in. All routes are public
 * (nobody is signed in yet) and share one rate-limit bucket.
 *
 *   GET  /api/auth/google          starts: redirects to Google
 *   GET  /api/auth/callback        Google's redirect back (the URI registered in Google Cloud)
 *   GET  /api/auth/google/pending  the read-only profile for the confirm screen
 *   POST /api/auth/google/confirm  creates the account for a first-time user
 *
 * The browser only ever ends up on the site: signed in (/welcome), at the
 * confirm screen, or back on /login with a flag the screen already understands.
 */
@Controller('api/auth')
export class GoogleAuthController {
  constructor(private readonly google: GoogleAuthService) {}

  @Public()
    @Get('google')
  async start(@Req() request: Request, @Res() response: Response) {
    const rememberParam = one(request.query.remember);
    const rememberMe = rememberParam === '1' || rememberParam === 'true';
    const started = await this.google.start(rememberMe);
    if (!started) {
      await this.google.fail('not_configured', this.context(request));
      return response.redirect(this.loginUrl('not_configured'));
    }
    response.append(
      'Set-Cookie',
      serializeCookie(GOOGLE_STATE_COOKIE, started.state, {
        maxAgeSeconds: GOOGLE_STATE_TTL_SECONDS,
        path: GOOGLE_COOKIE_PATH,
      }),
    );
    return response.redirect(started.url);
  }

  // Google adds parameters of its own (scope, authuser, prompt, ...), so the
  // query is read by hand instead of through the whitelist-only ValidationPipe.
  @Public()
    @Get('callback')
  async callback(
    @Req() request: Request,
    @Res() response: Response,
  ) {
    const query = request.query;
    const cookies = parseCookies(request.headers.cookie);
    const outcome = await this.google.handleCallback(
      { code: one(query.code), state: one(query.state), error: one(query.error) },
      cookies[GOOGLE_STATE_COOKIE],
      this.context(request),
    );

    // The state cookie has done its job whatever happened.
    response.append('Set-Cookie', clearCookie(GOOGLE_STATE_COOKIE, GOOGLE_COOKIE_PATH));

    if (outcome.kind === 'signed_in') {
      for (const cookie of sessionCookies(outcome.tokens)) response.append('Set-Cookie', cookie);
      if (outcome.tokens.deviceCookie) response.append('Set-Cookie', outcome.tokens.deviceCookie);
      return response.redirect(`${this.google.webAppUrl}/welcome`);
    }
    if (outcome.kind === 'needs_confirm') {
      response.append(
        'Set-Cookie',
        serializeCookie(GOOGLE_PENDING_COOKIE, outcome.ticket, {
          maxAgeSeconds: GOOGLE_PENDING_TTL_SECONDS,
          path: GOOGLE_COOKIE_PATH,
        }),
      );
      // name and email in the URL are display-only: the confirm step ignores
      // them and uses the profile held server-side (see GET google/pending).
      const params = new URLSearchParams({
        name: outcome.profile.name,
        email: outcome.profile.email,
      });
      return response.redirect(`${this.google.webAppUrl}/google/confirm?${params.toString()}`);
    }
    return response.redirect(this.loginUrl(outcome.reason));
  }

  @Public()
    @Get('google/pending')
  async pending(@Req() request: Request) {
    const cookies = parseCookies(request.headers.cookie);
    const profile = await this.google.pendingProfile(cookies[GOOGLE_PENDING_COOKIE]);
    return { name: profile.name, email: profile.email, picture: profile.picture ?? null };
  }

  @Public()
    @Post('google/confirm')
  async confirm(
    @Body() dto: GoogleConfirmDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookies = parseCookies(request.headers.cookie);
    const tokens = await this.google.confirm(
      cookies[GOOGLE_PENDING_COOKIE],
      dto,
      this.context(request),
    );
    response.append('Set-Cookie', clearCookie(GOOGLE_PENDING_COOKIE, GOOGLE_COOKIE_PATH));
    for (const cookie of sessionCookies(tokens)) response.append('Set-Cookie', cookie);
    if (tokens.deviceCookie) response.append('Set-Cookie', tokens.deviceCookie);
    return { message: 'account created' };
  }

  private context(request: Request) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
      deviceCookie: parseCookies(request.headers.cookie)[DEVICE_COOKIE],
    };
  }

  /**
   * /login already shows a banner for ?error=google_cancelled and
   * ?error=google_failed; the reason rides along for the screens that want it.
   */
  private loginUrl(reason: GoogleFailureReason): string {
    const base = `${this.google.webAppUrl}/login?error=`;
    return reason === 'cancelled' ? `${base}google_cancelled` : `${base}google_failed&reason=${reason}`;
  }
}
