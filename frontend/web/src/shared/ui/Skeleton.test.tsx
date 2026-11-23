import { render, screen, within } from '@testing-library/react';

import {
  PageSkeleton,
  PULSE,
  SkeletonAvatar,
  SkeletonCard,
  SkeletonLine,
  SkeletonList,
  SkeletonListRow,
  SkeletonRegion,
} from './Skeleton';

describe('SkeletonRegion', () => {
  it('is one busy status region that says its label once, in words, and hides its shapes', () => {
    render(
      <SkeletonRegion label="Loading notifications…" testId="region">
        <SkeletonLine />
      </SkeletonRegion>,
    );

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(region).getByText('Loading notifications…')).toHaveClass('sr-only');
    // Everything but the label sits inside one hidden wrapper.
    const wrapper = region.querySelector('[aria-hidden="true"]');
    expect(wrapper).not.toBeNull();
    expect(wrapper).toContainElement(region.querySelector('[data-skeleton="line"]') as HTMLElement);
  });

  it('shimmers only when motion is allowed (prefers-reduced-motion turns the animation off)', () => {
    render(
      <SkeletonRegion>
        <SkeletonLine />
      </SkeletonRegion>,
    );
    const wrapper = screen.getByRole('status').querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(PULSE).toBe('motion-safe:animate-pulse');
    expect(wrapper.className).toContain('motion-safe:animate-pulse');
    // No bare `animate-pulse` anywhere: it would ignore the reduced-motion setting.
    expect(document.querySelectorAll('.animate-pulse')).toHaveLength(0);
  });
});

describe('the shapes', () => {
  it('are each hidden from screen readers and sized by the caller', () => {
    render(
      <>
        <SkeletonLine className="h-4 w-2/5" />
        <SkeletonAvatar size={48} />
        <SkeletonAvatar size={44} square />
        <SkeletonCard testId="card" />
      </>,
    );
    const line = document.querySelector('[data-skeleton="line"]') as HTMLElement;
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line).toHaveClass('h-4', 'w-2/5');

    const [round, square] = Array.from(document.querySelectorAll('[data-skeleton="avatar"]')) as HTMLElement[];
    expect(round).toHaveStyle({ width: '48px', height: '48px' });
    expect(round).toHaveClass('rounded-full');
    expect(square).toHaveClass('rounded-xl');
    expect(screen.getByTestId('card')).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws list rows with a photo, the name lines and, when the real row has one, a button shape', () => {
    render(
      <ul>
        <SkeletonListRow action lines={2} />
      </ul>,
    );
    const row = screen.getByTestId('skeleton-row');
    expect(row).toHaveAttribute('aria-hidden', 'true');
    expect(row.querySelectorAll('[data-skeleton="line"]')).toHaveLength(3);
    expect(row.querySelector('[data-skeleton="button"]')).not.toBeNull();
  });

  it('repeats rows in a list', () => {
    render(<SkeletonList rows={5} />);
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(5);
  });
});

describe('PageSkeleton', () => {
  it('draws the bar and the content in one busy region, with nothing to click', () => {
    render(
      <PageSkeleton label="Loading your wallet…" container="mx-auto max-w-2xl">
        <SkeletonLine />
      </PageSkeleton>,
    );
    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveTextContent('Loading your wallet…');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(region.querySelector('.max-w-2xl')).not.toBeNull();
  });
});
