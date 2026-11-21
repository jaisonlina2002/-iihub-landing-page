import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GoogleSignupButton, { GOOGLE_START_PATH } from './GoogleSignupButton';
import { API_BASE_URL } from '@/shared/api-client/client';

describe('GoogleSignupButton', () => {
  it('sends the browser to the backend Google endpoint', async () => {
    const navigate = jest.fn();
    render(<GoogleSignupButton navigate={navigate} />);

    await userEvent.click(
      screen.getByRole('button', { name: /continue with google/i }),
    );

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(`${API_BASE_URL}${GOOGLE_START_PATH}`);
    expect(GOOGLE_START_PATH).toBe('/api/auth/google');
  });

  it('shows that it is leaving, and ignores a second click', async () => {
    const navigate = jest.fn();
    render(<GoogleSignupButton navigate={navigate} />);

    const button = screen.getByRole('button', { name: /continue with google/i });
    await userEvent.click(button);

    const busy = screen.getByRole('button', { name: /opening google/i });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');

    await userEvent.click(busy);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('no longer shows the "coming soon" notice', async () => {
    render(<GoogleSignupButton navigate={jest.fn()} />);
    await userEvent.click(
      screen.getByRole('button', { name: /continue with google/i }),
    );

    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sprint 6/i)).not.toBeInTheDocument();
  });
});
