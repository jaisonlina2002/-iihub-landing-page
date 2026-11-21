import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import FeedPageSkeleton from '../../features/feed/components/FeedSkeleton';
import {
  AuthScreenSkeleton,
  CreateRouteSkeleton,
  ListSkeleton,
  NetworkRouteSkeleton,
  NotificationsRouteSkeleton,
  OrgPageSkeleton,
  OrgPostRowsSkeleton,
  OrgWorkspaceRouteSkeleton,
  OrgWorkspaceSkeleton,
  PostFormSkeleton,
  PostRouteSkeleton,
  PostSkeleton,
  PostTypesSkeleton,
  ProfileRouteSkeleton,
  ProfileSkeleton,
  SearchResultsSkeleton,
  SearchRouteSkeleton,
  SettingsRouteSkeleton,
  SettingsRowsSkeleton,
  SettingsSkeleton,
  SetupRouteSkeleton,
  SetupSkeleton,
  WalletRouteSkeleton,
  WalletSkeleton,
} from './PageSkeletons';

/** Every skeleton a page or a `loading.tsx` shows, with the words a screen reader hears for it. */
const CASES: [string, ReactElement, string][] = [
  ['feed route', <FeedPageSkeleton key="feed" />, 'Loading…'],
  ['profile', <ProfileSkeleton key="p" />, 'Loading profile…'],
  ['profile route', <ProfileRouteSkeleton key="pr" />, 'Loading profile…'],
  ['network route', <NetworkRouteSkeleton key="n" />, 'Loading your network…'],
  ['notifications route', <NotificationsRouteSkeleton key="no" />, 'Loading notifications…'],
  ['a list', <ListSkeleton key="l" label="Loading your connections…" action />, 'Loading your connections…'],
  ['wallet', <WalletSkeleton key="w" />, 'Loading your wallet…'],
  ['wallet route', <WalletRouteSkeleton key="wr" />, 'Loading your wallet…'],
  ['search people', <SearchResultsSkeleton key="s1" kind="people" />, 'Searching…'],
  ['search posts', <SearchResultsSkeleton key="s2" kind="posts" />, 'Searching…'],
  ['search route', <SearchRouteSkeleton key="sr" />, 'Loading search…'],
  ['one post', <PostSkeleton key="po" />, 'Loading the post…'],
  ['post route', <PostRouteSkeleton key="por" />, 'Loading the post…'],
  ['settings', <SettingsSkeleton key="se" />, 'Loading your settings…'],
  ['settings route', <SettingsRouteSkeleton key="ser" />, 'Loading your settings…'],
  ['settings rows', <SettingsRowsSkeleton key="srs" label="Loading your sessions…" />, 'Loading your sessions…'],
  ['post types', <PostTypesSkeleton key="pt" />, 'Loading post types…'],
  ['post form', <PostFormSkeleton key="pf" />, 'Loading the form…'],
  ['create route', <CreateRouteSkeleton key="cr" />, 'Loading the composer…'],
  ['org workspace', <OrgWorkspaceSkeleton key="ow" label="Loading your dashboard…" />, 'Loading your dashboard…'],
  ['org workspace route', <OrgWorkspaceRouteSkeleton key="owr" />, 'Loading…'],
  ['org posts', <OrgPostRowsSkeleton key="op" />, 'Loading posts…'],
  ['public org page', <OrgPageSkeleton key="opg" />, 'Loading the page…'],
  ['set-up', <SetupSkeleton key="su" />, 'Loading your profile…'],
  ['set-up route', <SetupRouteSkeleton key="sur" label="Loading your organisation profile…" />, 'Loading your organisation profile…'],
  ['auth screen', <AuthScreenSkeleton key="a" />, 'Loading…'],
  ['auth card', <AuthScreenSkeleton key="ac" variant="card" />, 'Loading…'],
];

describe.each(CASES)('the %s skeleton', (_name, element, label) => {
  it('is exactly one busy region, says what is loading once, and hides every shape', () => {
    render(element);

    const regions = screen.getAllByRole('status');
    expect(regions).toHaveLength(1);
    const region = regions[0]!;
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveTextContent(label);

    // The label is the only thing a screen reader can reach: everything else is aria-hidden.
    for (const child of Array.from(region.children)) {
      if (child.classList.contains('sr-only')) continue;
      expect(child).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('has nothing to click while it loads', () => {
    render(element);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('shimmers only when reduced motion is not asked for', () => {
    const { container } = render(element);
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(0);
    expect(container.querySelector('[class*="motion-safe:animate-pulse"]')).not.toBeNull();
  });
});

describe('page shapes', () => {
  it('the people list draws the rows with a button shape where the real rows have Connect', () => {
    render(<ListSkeleton label="Loading…" rows={3} action />);
    const rows = screen.getAllByTestId('skeleton-row');
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.querySelector('[data-skeleton="button"]')).not.toBeNull();
  });

  it('search draws organisations with square logos and people with round photos', () => {
    const { unmount } = render(<SearchResultsSkeleton kind="orgs" />);
    expect(document.querySelector('[data-skeleton="avatar"]')).toHaveClass('rounded-xl');
    unmount();
    render(<SearchResultsSkeleton kind="people" />);
    expect(document.querySelector('[data-skeleton="avatar"]')).toHaveClass('rounded-full');
    expect(document.querySelector('[data-skeleton="avatar"]')).toHaveStyle({ width: '48px' });
  });

  it('the route versions draw the navy bar above the content', () => {
    const { container } = render(<WalletRouteSkeleton />);
    expect(container.querySelector('.from-\\[\\#0F172A\\]')).not.toBeNull();
  });
});
