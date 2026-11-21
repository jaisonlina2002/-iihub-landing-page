'use client';

import { useRef, useState, type DragEvent } from 'react';
import { fitAvatar } from '@/features/media/avatar';
import { COVER_RECOMMENDED, fitCover } from '@/features/profile/cover';
import { saveOrgCover, saveOrgLogo } from '@/features/organization/api/orgProfile';
import { displayMessage } from '@/shared/api-client/user-message';

type Kind = 'logo' | 'cover';

interface OrgImagePickerProps {
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  /** Called with the images as they are after each change. */
  onChange: (images: { logoUrl: string | null; coverUrl: string | null }) => void;
  /** The design preview: nothing is sent to the server. */
  preview?: boolean;
}

const ACCEPT = 'image/png,image/jpeg,image/webp';

function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  return letters || '?';
}

function Icon({ path, className = 'h-5 w-5' }: { path: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={path} />
    </svg>
  );
}

const CAMERA = 'M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z';
const IMAGE = 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm0 11 5-5 4 4 3-3 5 5M8.5 9.5h.01';

const glass =
  'inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/90 px-3 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur transition hover:bg-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 disabled:cursor-wait disabled:opacity-60';

/**
 * The top of the page, edited the way it will look: the cover banner across the
 * top and the logo sitting on its lower edge. An empty banner is a drop area
 * (click it, or drag a picture onto it); a filled one has Change and Remove on
 * it. The logo has a camera button on its corner and the same Change and Remove
 * beside it. Each picture is resized in the browser and saved straight away, so
 * there is no extra Save press. A failed upload says why and keeps the old one.
 */
export default function OrgImagePicker({ name, logoUrl, coverUrl, onChange, preview = false }: OrgImagePickerProps) {
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Kind | null>(null);

  async function apply(kind: Kind, image: string | null) {
    if (preview) {
      onChange({ logoUrl: kind === 'logo' ? image : logoUrl, coverUrl: kind === 'cover' ? image : coverUrl });
      return;
    }
    const saved = await (kind === 'logo' ? saveOrgLogo(image) : saveOrgCover(image));
    onChange({ logoUrl: saved.logoUrl, coverUrl: saved.coverUrl });
  }

  async function choose(kind: Kind, file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(kind);
    try {
      const image = kind === 'logo' ? await fitAvatar(file, 'org-logo') : await fitCover(file, 'org-cover');
      await apply(kind, image);
    } catch (failure) {
      setError(displayMessage(failure, 'We could not use that image. Try another.'));
    } finally {
      setBusy(null);
      const input = kind === 'logo' ? logoInput.current : coverInput.current;
      if (input) input.value = '';
    }
  }

  async function remove(kind: Kind) {
    setError(null);
    setBusy(kind);
    try {
      await apply(kind, null);
    } catch (failure) {
      setError(displayMessage(failure, 'We could not remove that image. Try again.'));
    } finally {
      setBusy(null);
    }
  }

  const drop = (kind: Kind) => ({
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDragging(kind);
    },
    onDragLeave: () => setDragging(null),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDragging(null);
      void choose(kind, event.dataTransfer.files?.[0]);
    },
  });

  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-slate-700">Logo and cover banner</p>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {/* Cover banner */}
        <div {...drop('cover')} className="relative h-32 sm:h-36">
          {coverUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={coverUrl} alt="Cover banner" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute right-3 top-3 flex gap-2">
                <button type="button" className={glass} disabled={busy !== null} onClick={() => coverInput.current?.click()}>
                  <Icon path={CAMERA} className="h-4 w-4" />
                  {busy === 'cover' ? 'Preparing…' : 'Change banner'}
                </button>
                <button type="button" className={glass} disabled={busy !== null} onClick={() => void remove('cover')} aria-label="Remove banner">
                  Remove
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => coverInput.current?.click()}
              className={`flex h-full w-full flex-col items-center justify-center gap-1 border-b-2 border-dashed px-4 text-center transition focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-navy/30 disabled:cursor-wait ${
                dragging === 'cover' ? 'border-brand-navy bg-brand-mist' : 'border-slate-300 bg-slate-50 hover:bg-brand-mist'
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-navy shadow-sm ring-1 ring-slate-200">
                <Icon path={IMAGE} />
              </span>
              <span className="text-sm font-semibold text-slate-800">{busy === 'cover' ? 'Preparing…' : 'Add a cover banner'}</span>
              <span className="text-xs text-slate-500">Drag a picture here or click to browse. Best at {COVER_RECOMMENDED}.</span>
            </button>
          )}
        </div>

        {/* Logo, sitting on the banner's lower edge */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-4">
          <div {...drop('logo')} className="relative z-10 -mt-10 shrink-0">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt="Logo"
                className={`h-20 w-20 rounded-2xl bg-white object-cover shadow-lg ring-4 ${dragging === 'logo' ? 'ring-brand-navy' : 'ring-white'}`}
              />
            ) : (
              <span
                role="img"
                aria-label="Logo placeholder"
                className={`flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-navy to-[#0b52bd] text-2xl font-bold text-white shadow-lg ring-4 ${dragging === 'logo' ? 'ring-brand-orange' : 'ring-white'}`}
              >
                {initials(name)}
              </span>
            )}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => logoInput.current?.click()}
              aria-label={logoUrl ? 'Change logo' : 'Upload logo'}
              className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-brand-navy text-white shadow-md ring-2 ring-white transition hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 disabled:cursor-wait disabled:opacity-60"
            >
              <Icon path={CAMERA} className="h-4 w-4" />
            </button>
          </div>

          <div className="min-w-0 flex-1 pt-2">
            <p className="text-sm font-semibold text-slate-800">{busy === 'logo' ? 'Preparing your logo…' : 'Logo'}</p>
            <p className="text-xs text-slate-500">Square. Shown on your page and next to your posts. JPG, PNG or WebP.</p>
          </div>

          {logoUrl && busy === null ? (
            <button
              type="button"
              onClick={() => void remove('logo')}
              aria-label="Remove logo"
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : null}

      <input
        ref={logoInput}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Upload a logo file"
        onChange={(event) => void choose('logo', event.target.files?.[0])}
      />
      <input
        ref={coverInput}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Upload a cover banner file"
        onChange={(event) => void choose('cover', event.target.files?.[0])}
      />
    </div>
  );
}
