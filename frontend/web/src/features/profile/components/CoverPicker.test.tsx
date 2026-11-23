import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import CoverPicker from './CoverPicker';

const saveCover = jest.fn();
jest.mock('@/features/profile/api/profileSetup', () => ({ saveCover: (...a: unknown[]) => saveCover(...a) }));

describe('CoverPicker: change the cover of the profile card', () => {
  beforeEach(() => {
    saveCover.mockReset();
    saveCover.mockResolvedValue('');
  });

  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Change cover' }));

  it('opens a panel with the built-in covers, marking the current one', () => {
    render(<CoverPicker current="preset:ocean" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    open();
    expect(screen.getByRole('dialog', { name: 'Change cover' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').length).toBeGreaterThanOrEqual(6);
    expect(screen.getByRole('radio', { name: 'Ocean' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Saffron dawn' })).toHaveAttribute('aria-checked', 'false');
  });

  it('saves the chosen cover at once, tells the page, and closes', async () => {
    const updated = jest.fn();
    window.addEventListener('iihub:profile-updated', updated);
    render(<CoverPicker current="" />);
    open();
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Saffron dawn' }));
    });
    expect(saveCover).toHaveBeenCalledWith('preset:saffron');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updated).toHaveBeenCalled();
    window.removeEventListener('iihub:profile-updated', updated);
  });

  it('saves the default cover as an empty value', async () => {
    render(<CoverPicker current="preset:ocean" />);
    open();
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Indigo night' }));
    });
    expect(saveCover).toHaveBeenCalledWith('');
  });

  it('says so, and stays open, when the cover could not be saved', async () => {
    saveCover.mockRejectedValue(new Error('down'));
    render(<CoverPicker current="" />);
    open();
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Plum' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('closes on Escape and offers the way back to the default for an uploaded picture', () => {
    render(<CoverPicker current="data:image/jpeg;base64,/9j/4AAQ" />);
    open();
    expect(screen.getByRole('button', { name: 'Use the default cover' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
