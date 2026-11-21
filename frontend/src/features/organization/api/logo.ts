/**
 * The organisation/institution logo: status, upload and removal. The file is
 * the only untrusted thing on this page - the bytes are checked on the
 * server against both the declared type and the magic bytes.
 */

import { API_BASE_URL } from '../../../shared/api-client/client';
import { safeServerText } from '../../../shared/api-client/user-message';

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export interface LogoView {
  status: 'pending' | 'clean' | 'not_set' | 'infected' | 'failed';
  fileName?: string;
  contentType?: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export class LogoError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'LogoError';
    this.status = status;
  }
}

const FALLBACKS: Record<number, string> = {
  401: 'Please sign in to your organisation account.',
  403: 'This page is for organisation and institution admins.',
};

const serverMessage = async (response: Response): Promise<string | null> => {
  try {
    const data = (await response.json()) as { message?: unknown } | null;
    const raw = data?.message;
    if (typeof raw === 'string' && raw) return raw;
    if (Array.isArray(raw) && typeof raw[0] === 'string') return raw.join(', ');
    return null;
  } catch {
    return null;
  }
};

async function call<T>(path: string, init: RequestInit, allowNotFound = false): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new LogoError('Cannot reach the server. Check your connection.');
  }

  if (response.status === 404 && allowNotFound) {
    return undefined as T;
  }
  if (!response.ok) {
    const message = await serverMessage(response);
    throw new LogoError(
      FALLBACKS[response.status] ??
        safeServerText(response.status, message) ??
        'Something went wrong. Please try again.',
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    return undefined as T;
  }
}

/** 404 means none is set — not an error state for the screen. */
export function getLogoStatus(): Promise<LogoView> {
  return call<LogoView>('/api/org/logo', { method: 'GET' }, true).then(
    (view) => view ?? { status: 'not_set' as const },
  );
}

export function uploadLogo(file: File): Promise<LogoView> {
  const body = new FormData();
  body.append('file', file);
  return call<{ status: 'pending' | 'clean' }>('/api/org/logo', { method: 'POST', body }).then(
    (result) => ({ status: result.status ?? 'pending' }),
  );
}

export function deleteLogo(): Promise<void> {
  return call<void>('/api/org/logo', { method: 'DELETE' });
}
