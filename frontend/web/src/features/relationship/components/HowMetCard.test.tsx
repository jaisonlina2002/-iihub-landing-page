import { fireEvent, render, screen } from '@testing-library/react';

import HowMetCard, { HowMetLine } from './HowMetCard';

import type { HowMetContext } from '@/features/relationship/api/network';

const ZOHO = '11111111-1111-4111-8111-111111111111';

const context: HowMetContext = {
  mode: 'matched',
  recommended: 'work:zoho',
  options: [
    {
      key: 'work:zoho',
      kind: 'work',
      placeId: ZOHO,
      placeName: 'Zoho',
      shared: true,
      together: '2022–2023',
      years: '2021–2023',
    },
    {
      key: 'work:tcs',
      kind: 'work',
      placeId: null,
      placeName: 'TCS',
      shared: false,
      together: null,
      years: '2019–2021',
    },
    {
      key: 'college:psg',
      kind: 'college',
      placeId: null,
      placeName: 'PSG College',
      shared: false,
      together: null,
      years: '2015–2019',
    },
    {
      key: 'i2hub',
      kind: 'i2hub',
      placeId: null,
      placeName: null,
      shared: false,
      together: null,
      years: null,
    },
    {
      key: 'other',
      kind: 'other',
      placeId: null,
      placeName: null,
      shared: false,
      together: null,
      years: null,
    },
  ],
};

const privateContext: HowMetContext = {
  ...context,
  mode: 'self',
  recommended: null,
  options: context.options.map((o) => ({
    ...o,
    shared: false,
    together: null,
  })),
};

function setup(ctx: HowMetContext = context) {
  const onSend = jest.fn();
  const onCancel = jest.fn();
  render(
    <HowMetCard
      name="Priya Raman"
      context={ctx}
      busy={false}
      error={null}
      onSend={onSend}
      onCancel={onCancel}
    />
  );
  return { onSend, onCancel };
}

describe('HowMetCard', () => {
  it('opens as a modal with the place you were both at picked, and sends it', () => {
    const { onSend } = setup();
    expect(
      screen.getByRole('dialog', { name: 'How do you know Priya?' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Worked together/ })
    ).toBeChecked();
    expect(screen.getByRole('radio', { name: /Zoho/ })).toBeChecked();
    expect(
      screen.getByText('Priya was there too · 2022–2023')
    ).toBeInTheDocument();
    expect(screen.getByText('Worked together at Zoho')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(onSend).toHaveBeenCalledWith({
      kind: 'work',
      placeId: ZOHO,
      placeName: 'Zoho',
    });
  });

  it('with a private profile, asks how and then where, and marks nothing as shared', () => {
    const { onSend } = setup(privateContext);
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeDisabled();
    expect(screen.queryByText(/was there too/)).toBeNull();

    // Two workplaces: "where" is asked, nothing picked yet.
    fireEvent.click(screen.getByRole('radio', { name: /Worked together/ }));
    expect(
      screen.getByText('Where did you work together?')
    ).toBeInTheDocument();
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /TCS/ }));
    expect(screen.getByText('Worked together at TCS')).toBeInTheDocument();

    // One college: picked at once.
    fireEvent.click(screen.getByRole('radio', { name: /Studied together/ }));
    expect(screen.getByRole('radio', { name: /PSG College/ })).toBeChecked();
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith({
      kind: 'college',
      placeId: null,
      placeName: 'PSG College',
    });
  });

  it('needs a few words for Somewhere else, and sends them trimmed', () => {
    const { onSend } = setup(privateContext);
    fireEvent.click(screen.getByRole('radio', { name: /Somewhere else/ }));
    const send = screen.getByRole('button', { name: 'Send request' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Where did you meet?'), {
      target: { value: '  Hackathon ' },
    });
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith({ kind: 'other', other: 'Hackathon' });
  });

  it('hides a way you have no places for', () => {
    setup({
      ...privateContext,
      options: privateContext.options.filter((o) => o.kind !== 'work'),
    });
    expect(screen.queryByRole('radio', { name: /Worked together/ })).toBeNull();
    expect(
      screen.getByRole('radio', { name: /Met on I2HUB/ })
    ).toBeInTheDocument();
  });

  it('Skip sends with no answer; Cancel and Escape send nothing', () => {
    const { onSend, onCancel } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSend).toHaveBeenCalledWith();
  });
});

describe('HowMetLine', () => {
  it('shows the receiver whether the place is on their profile', () => {
    const { rerender } = render(
      <HowMetLine
        howMet={{
          kind: 'work',
          placeName: 'Zoho',
          other: null,
          check: 'match',
        }}
      />
    );
    expect(screen.getByText('Worked together at Zoho')).toBeInTheDocument();
    expect(screen.getByText('On your profile too')).toBeInTheDocument();
    rerender(
      <HowMetLine
        howMet={{
          kind: 'college',
          placeName: 'PSG',
          other: null,
          check: 'none',
        }}
      />
    );
    expect(screen.getByText('Not on your profile')).toBeInTheDocument();
    rerender(
      <HowMetLine
        sent
        howMet={{
          kind: 'other',
          placeName: null,
          other: 'Hackathon',
          check: null,
        }}
      />
    );
    expect(screen.getByText('You said:')).toBeInTheDocument();
    expect(screen.queryByText(/on your profile/i)).toBeNull();
  });
});
