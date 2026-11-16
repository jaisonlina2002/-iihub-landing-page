import { fireEvent, render, screen } from '@testing-library/react';

import HowMetCard, { HowMetLine } from './HowMetCard';

import type { HowMetContext } from '@/lib/api/network';

const ZOHO = '11111111-1111-4111-8111-111111111111';

const context: HowMetContext = {
  mode: 'matched',
  recommended: 'work:zoho',
  options: [
    { key: 'work:zoho', kind: 'work', placeId: ZOHO, placeName: 'Zoho', shared: true, together: '2022–2023', years: '2021–2023' },
    { key: 'college:psg', kind: 'college', placeId: null, placeName: 'PSG College', shared: false, together: null, years: '2017–2021' },
    { key: 'i2hub', kind: 'i2hub', placeId: null, placeName: null, shared: false, together: null, years: null },
    { key: 'other', kind: 'other', placeId: null, placeName: null, shared: false, together: null, years: null },
  ],
};

function setup() {
  const onSend = jest.fn();
  const onCancel = jest.fn();
  render(<HowMetCard name="Priya Raman" context={context} busy={false} error={null} onSend={onSend} onCancel={onCancel} />);
  return { onSend, onCancel };
}

describe('HowMetCard', () => {
  it('picks the best match and sends it', () => {
    const { onSend } = setup();
    expect(screen.getByRole('heading', { name: 'How do you know Priya?' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Zoho/ })).toBeChecked();
    expect(screen.getByText('Best match')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onSend).toHaveBeenCalledWith({ kind: 'work', placeId: ZOHO, placeName: 'Zoho' });
  });

  it('needs text for Other, and sends it trimmed', () => {
    const { onSend } = setup();
    fireEvent.click(screen.getByRole('radio', { name: /Other/ }));
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Where you met Priya'), { target: { value: '  Hackathon ' } });
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith({ kind: 'other', other: 'Hackathon' });
  });

  it('Skip sends with no answer; Cancel sends nothing', () => {
    const { onSend, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSend).toHaveBeenCalledWith();
  });
});

describe('HowMetLine', () => {
  it('shows the receiver whether the place is on their profile', () => {
    const { rerender } = render(<HowMetLine howMet={{ kind: 'work', placeName: 'Zoho', other: null, check: 'match' }} />);
    expect(screen.getByText('Worked at Zoho')).toBeInTheDocument();
    expect(screen.getByText('On your profile too')).toBeInTheDocument();
    rerender(<HowMetLine howMet={{ kind: 'college', placeName: 'PSG', other: null, check: 'none' }} />);
    expect(screen.getByText('Not on your profile')).toBeInTheDocument();
    rerender(<HowMetLine sent howMet={{ kind: 'other', placeName: null, other: 'Hackathon', check: null }} />);
    expect(screen.getByText('You said:')).toBeInTheDocument();
    expect(screen.queryByText(/on your profile/i)).toBeNull();
  });
});
