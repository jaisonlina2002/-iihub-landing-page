import { act, fireEvent, render, screen } from '@testing-library/react';

import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';

import GoogleConfirmForm from './GoogleConfirmForm';

const back = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back }),
}));

// The signed-in shell loads the account on its own; this file only checks the legal text around it.
jest.mock('@/components/app/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const setHistory =(length: number, referrer: string) => {
  Object.defineProperty(window.history, 'length', {
    value: length,
    configurable: true,
  });
  Object.defineProperty(document, 'referrer', {
    value: referrer,
    configurable: true,
  });
};

describe('Terms and Privacy pages', () => {
  afterEach(() => {
    back.mockReset();
    setHistory(1, '');
  });

  it('shows the current wording, its version and the draft notice', () => {
    render(<TermsPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: /terms & conditions/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Version 2026-11-08/)).toBeInTheDocument();
    expect(screen.getByText(/draft pending legal review/i)).toBeInTheDocument();
    // The agreement's key clauses are all present, in 20 numbered sections.
    for (const name of [
      'Reviews, alerts, suggestions and notifications',
      'Grievance redressal',
      'Intellectual property ownership',
      'Public disclosure of ideas',
      'Verification, AI checks and certification',
      'Governing law and disputes',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(20);
  });

  it('describes the data the privacy policy covers, with the same version', () => {
    render(<PrivacyPage />);

    expect(screen.getByText(/Version 2026-11-08/)).toBeInTheDocument();
    for (const name of [
      'Who can see your profile',
      'Your choices and your rights',
      'Children and young people',
      'Complaints and the Grievance Officer',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
  });

  it('opened from the sign-up form in a new tab: Back closes it and returns to the form tab', () => {
    setHistory(1, '');
    const focus = jest.fn();
    const close = jest.spyOn(window, 'close').mockImplementation(() => undefined);
    Object.defineProperty(window, 'opener', {
      value: { focus },
      configurable: true,
    });
    render(<TermsPage />);

    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(focus).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/close this tab/i)).not.toBeInTheDocument();

    Object.defineProperty(window, 'opener', { value: null, configurable: true });
    close.mockRestore();
  });

  it('opened directly: no Back button, a link to sign up instead', () => {
    setHistory(1, '');
    render(<TermsPage />);

    expect(
      screen.queryByRole('button', { name: /back/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /go to sign up/i })
    ).toHaveAttribute('href', '/signup');
  });

  it('opened in the same tab: Back returns to the page the person came from', () => {
    setHistory(3, `${window.location.origin}/signup`);
    render(<TermsPage />);

    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('opened from Settings', () => {
  it('shows the same text inside the app with a way back to Settings, not the sign-up layout', async () => {
    // Next 15 passes searchParams as a Promise; the page unwraps it with use(), so let it resolve.
    await act(async () => {
      render(<TermsPage searchParams={Promise.resolve({ from: 'settings' })} />);
    });

    expect(screen.getByRole('heading', { level: 1, name: /terms & conditions/i })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(20);
    expect(screen.getByRole('link', { name: /back to settings/i })).toHaveAttribute('href', '/settings#help-legal');
    expect(screen.queryByRole('link', { name: /go to sign up/i })).not.toBeInTheDocument();
    // The Privacy | Terms toggle keeps the reader in the same view.
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy?from=settings');
  });
});

describe('consent links', () => {
  it('open Terms and Privacy in a new tab, so the form keeps what was typed', () => {
    render(<GoogleConfirmForm name="Asha Rao" email="asha@example.in" />);

    for (const [name, href] of [
      ['Terms & Conditions', '/terms'],
      ['Privacy Policy', '/privacy'],
    ] as const) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'opener');
    }
  });
});
