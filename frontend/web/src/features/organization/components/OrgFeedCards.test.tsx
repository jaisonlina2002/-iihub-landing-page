import { render, screen, within } from '@testing-library/react';

import { OrgProfileCard, OrgStrengthCard } from './OrgFeedCards';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const org = {
  kind: 'organization' as const,
  id: 'org-1',
  slug: 'iit-patna-agritch',
  name: 'IIT Patna Agritech Lab',
  type: 'company',
  domain: 'iitp.ac.in',
  status: 'verified',
  verified: true,
  statusReason: null,
  logoUrl: null,
  coverUrl: null,
  profile: {
    about: null,
    city: 'Patna',
    website: null,
    linkedinUrl: null,
    contactEmail: null,
    tagline: 'Low-cost sensing for farms.',
    industry: null,
    sizeBand: null,
    foundedYear: null,
    address: null,
    state: 'Bihar',
    establishedYear: null,
    accreditation: null,
  },
  completeness: { percent: 40, missing: ['about', 'website'] },
};

describe('Organisation side cards', () => {
  describe('while the page summary is still loading', () => {
    it('the strength card draws placeholder shapes, not a bare "…"', () => {
      render(<OrgStrengthCard org={null} />);
      // "…" reads as "your page has nothing"; a skeleton reads as "arriving".
      expect(screen.queryByText('…')).toBeNull();
      expect(screen.queryByText(/Complete$/)).toBeNull();

      const shapes = Array.from(document.querySelectorAll('[data-skeleton="line"]'));
      expect(shapes.length).toBeGreaterThan(0);
      for (const shape of shapes) expect(shape).toHaveAttribute('aria-hidden', 'true');
    });

    it('the profile card draws a placeholder name, not "Your organisation"', () => {
      render(<OrgProfileCard org={null} />);
      expect(screen.queryByText('Your organisation')).toBeNull();

      const card = screen.getByRole('region', { name: 'Your organisation' });
      expect(card.querySelectorAll('[data-skeleton="line"]').length).toBeGreaterThan(0);
    });
  });

  describe('once the page summary has loaded', () => {
    it('the strength card shows the percentage and the fields still to add', () => {
      render(<OrgStrengthCard org={org} />);
      expect(screen.getByText('40% Complete')).toBeInTheDocument();
      expect(screen.getByText(/Add your about/)).toBeInTheDocument();
      expect(screen.getByText(/Add your website/)).toBeInTheDocument();
    });

    it('the profile card shows the name, the kind and the place', () => {
      render(<OrgProfileCard org={org} />);
      const card = screen.getByRole('region', { name: 'Your organisation' });
      expect(within(card).getByText('IIT Patna Agritech Lab')).toBeInTheDocument();
      // "Organisation • Patna" - the kind and the place on one line.
      expect(within(card).getByText(/Organisation/)).toHaveTextContent('Organisation • Patna');
    });
  });
});
