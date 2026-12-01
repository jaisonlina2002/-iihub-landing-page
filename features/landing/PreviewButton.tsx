import type { ButtonHTMLAttributes, ReactNode } from 'react';

const PREVIEW_TITLE = 'Preview only — destination to be configured after CEO approval';

export default function PreviewButton({
  children,
  title = PREVIEW_TITLE,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button {...props} type="button" aria-disabled="true" title={title}>
      {children}
    </button>
  );
}
