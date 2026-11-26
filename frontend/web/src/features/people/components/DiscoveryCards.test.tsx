import { render, screen } from '@testing-library/react';

import DiscoveryCards from './DiscoveryCards';
import { discoverPeople } from '@/features/profile/api/people';

const discover = discoverPeople as jest.MockedFunction<typeof discoverPeople>;
jest.mock('@/features/profile/api/people', () => ({
  ...jest.requireActual('@/features/profile/api/people'),
  discoverPeople: jest.fn(),
}));

describe('Feed discovery sidebar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    discover.mockImplementation(async (role) =>
      role === 'mentor'
        ? [
            {
              id: 'u1',
              name: 'Asha Rao',
              username: 'asha.rao',
              avatarUrl: null,
              headline: 'Engineer · Zoho',
              location: 'Chennai',
              bio: 'Mentor',
              skills: ['ROS2', 'Embedded'],
              verified: true,
            },
          ]
        : [],
    );
  });

  it('renders the four live sections with real data and honest empty states', async () => {
    render(<DiscoveryCards trends={[['robotics', 3]]} />);

    for (const title of [
      'Ecosystem Trends',
      'Recommended Mentors',
      'Freelancers for Hire',
      'Angel Investors',
    ]) {
      expect(screen.getByRole('region', { name: title })).toBeInTheDocument();
    }

    expect(await screen.findByRole('link', { name: /Asha Rao/ })).toHaveAttribute('href', '/profile/asha.rao');
    expect(screen.getByText('#robotics')).toBeInTheDocument();
    expect(screen.getByText('No freelancers have set up a profile yet.')).toBeInTheDocument();
    expect(screen.getByText('No investors have set up a profile yet.')).toBeInTheDocument();
    expect(discover).toHaveBeenCalledWith('mentor');
    expect(discover).toHaveBeenCalledWith('freelancer');
    expect(discover).toHaveBeenCalledWith('investor');
  });
});
