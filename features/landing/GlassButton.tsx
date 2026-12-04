import type { ButtonHTMLAttributes, ReactNode } from 'react';

import PreviewButton from './PreviewButton';

type GlassButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  icon: ReactNode;
};

export default function GlassButton({ children, icon, className = '', ...props }: GlassButtonProps) {
  return (
    <PreviewButton {...props} className={`ihub-glass-button ${className}`}>
      <span className="ihub-glass-shimmer" aria-hidden="true" />
      <span className="ihub-glass-icon" aria-hidden="true">{icon}</span>
      <span className="ihub-glass-label">{children}</span>
    </PreviewButton>
  );
}
