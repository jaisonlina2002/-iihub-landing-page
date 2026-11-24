import { fireEvent, render, screen } from '@testing-library/react';
import BackButton from './BackButton';
import { recordPathname, recordPopState, resetInAppHistory } from './inAppHistory';

const back = jest.fn();
const push = jest.fn();
let currentPathname = '/feed';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ back, push }),
  usePathname: () => currentPathname,
}));

describe('BackButton', () => {
  beforeEach(() => {
    resetInAppHistory();
    back.mockReset();
    push.mockReset();
    currentPathname = '/feed';
  });

  describe('with in-app history', () => {
    it('calls router.back() after a step taken inside the app', () => {
      recordPathname('/feed'); // the page this load opened on
      recordPathname('/post/test-123'); // one step inside the app

      currentPathname = '/post/test-123';
      render(<BackButton />);

      const button = screen.getByRole('button', { name: 'Back' });
      fireEvent.click(button);

      expect(back).toHaveBeenCalledTimes(1);
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('history is per page load, never carried over', () => {
    it('uses the fallback on a page opened from a link, even after earlier visits', () => {
      // A fresh load (WhatsApp link, new tab): only the opening page is known.
      recordPathname('/post/test-123');
      currentPathname = '/post/test-123';
      render(<BackButton />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(back).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledWith('/feed');
    });

    it('after going back to the first page, Back uses the fallback instead of leaving the site', () => {
      recordPathname('/feed');
      recordPathname('/post/test-123');
      recordPopState(); // browser Back
      recordPathname('/feed');
      currentPathname = '/feed';
      render(<BackButton />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(back).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledWith('/feed');
    });

    it('does not count the same page twice (React runs effects twice in development)', () => {
      recordPathname('/post/test-123');
      recordPathname('/post/test-123');
      currentPathname = '/post/test-123';
      render(<BackButton />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(back).not.toHaveBeenCalled();
    });
  });

  describe('without in-app history (fallback navigation)', () => {
    it('navigates to /feed on person pages', () => {
      currentPathname = '/post/test-123';
      render(<BackButton />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(back).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledWith('/feed');
    });

    it('navigates to /org/dashboard on /org/* pages', () => {
      currentPathname = '/org/applications';
      render(<BackButton />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(back).not.toHaveBeenCalled();
      expect(push).toHaveBeenCalledWith('/org/dashboard');
    });

    it('navigates to /login on /forgot-password, /reset-password, and /otp', () => {
      const authPaths = ['/forgot-password', '/reset-password', '/otp'];

      for (const p of authPaths) {
        currentPathname = p;
        const { unmount } = render(<BackButton />);

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(push).toHaveBeenLastCalledWith('/login');
        unmount();
      }
    });

    it('honours an explicit fallback prop override', () => {
      currentPathname = '/settings/profile';
      render(<BackButton fallback="/settings" />);

      fireEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(push).toHaveBeenCalledWith('/settings');
    });
  });

  describe('accessibility and styling', () => {
    it('renders an accessible button with 44px min touch target and focus ring', () => {
      render(<BackButton />);

      const button = screen.getByRole('button', { name: 'Back' });
      expect(button).toBeInTheDocument();
      expect(button).toHaveAttribute('aria-label', 'Back');
      expect(button.className).toContain('min-h-[44px]');
      expect(button.className).toContain('min-w-[44px]');
      expect(button.className).toContain('focus-visible:outline');
    });
  });
});
