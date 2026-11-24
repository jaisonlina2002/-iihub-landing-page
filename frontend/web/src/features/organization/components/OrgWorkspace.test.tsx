import { fireEvent, render, screen, within } from '@testing-library/react';
import OrgWorkspace from './OrgWorkspace';
import { ORG_NAV } from '@/features/organization/nav';

let path = '/org/dashboard';
// The workspace carries the shared Back button, which needs the router too.
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

const sidebar = () => screen.getByRole('navigation', { name: 'Organisation dashboard' });

describe('OrgWorkspace', () => {
  beforeEach(() => {
    path = '/org/dashboard';
  });

  it('lists every group of the organisation dashboard', () => {
    render(<OrgWorkspace>content</OrgWorkspace>);
    for (const group of ORG_NAV) {
      expect(within(sidebar()).getByRole('button', { name: new RegExp(group.label) })).toBeInTheDocument();
    }
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('highlights the current page', () => {
    path = '/org/profile';
    render(<OrgWorkspace>content</OrgWorkspace>);
    expect(within(sidebar()).getByRole('link', { name: 'Organisation profile' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it('never presents a pending feature as a working link', () => {
    render(<OrgWorkspace>content</OrgWorkspace>);
    const pending = ORG_NAV.flatMap((g) => g.items).filter((item) => !item.href);
    expect(pending.length).toBeGreaterThan(0);

    for (const item of pending) {
      expect(within(sidebar()).queryByRole('link', { name: new RegExp(item.label) })).toBeNull();
      const entry = within(sidebar()).getByText(item.label).closest('[aria-disabled="true"]') as HTMLElement;
      expect(entry).not.toBeNull();
      expect(within(entry).getByText('Pending')).toBeInTheDocument();
      expect(entry).toHaveTextContent(item.pending as string);
    }
  });

  it('links only to pages that exist', () => {
    render(<OrgWorkspace>content</OrgWorkspace>);
    const hrefs = within(sidebar())
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([
      '/org/dashboard',
      '/feed',
      '/org/profile',
      '/org/verification',
      '/org/people',
      '/create',
      '/org/posts',
      '/org/drafts',
      '/org/applications',
      '/org/settings/account',
      '/org/settings/security',
    ]);
  });

  it('collapses and expands a group', () => {
    render(<OrgWorkspace>content</OrgWorkspace>);
    const toggle = within(sidebar()).getByRole('button', { name: /Team management/ });

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar()).getByText('Members')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar()).queryByText('Members')).toBeNull();

    fireEvent.click(toggle);
    expect(within(sidebar()).getByText('Members')).toBeInTheDocument();
  });

  it('offers a menu toggle for small screens', () => {
    render(<OrgWorkspace>content</OrgWorkspace>);
    const toggle = screen.getByRole('button', { name: 'Dashboard menu' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Organisation dashboard (mobile)' })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Organisation dashboard (mobile)' })).toBeInTheDocument();
  });
});
