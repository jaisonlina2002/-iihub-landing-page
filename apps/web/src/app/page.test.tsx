import { render, screen } from '@testing-library/react';

import Home from './page';

// The health panel starts network probes as soon as it mounts. Component tests
// must not call the real backend, so the panel is replaced with a stub here.
jest.mock('@/components/health-status', () => ({
  __esModule: true,
  default: function MockHealthStatus() {
    return <div data-testid="health-status" />;
  },
}));

describe('Home page', () => {
  it('shows the IIHUB AEMS heading', () => {
    render(<Home />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'IIHUB AEMS' })
    ).toBeInTheDocument();
  });

  it('confirms the frontend initialized and renders the health panel', () => {
    render(<Home />);

    expect(
      screen.getByText('Frontend initialized successfully.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('health-status')).toBeInTheDocument();
  });
});
