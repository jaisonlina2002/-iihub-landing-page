import { fireEvent, render, screen } from '@testing-library/react';

import Composer from './Composer';

describe('Composer', () => {
  it('shows the message keypad and sends typed text', () => {
    const onSend = jest.fn();
    render(<Composer conversationId="c1" onSend={onSend} />);

    const input = screen.getByRole('textbox', { name: 'Message' });
    const send = screen.getByRole('button', { name: 'Send' });
    expect(input).toBeInTheDocument();
    expect(send).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Hello there' } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith('Hello there', []);
    expect(input).toHaveValue('');
  });

  it('sends on Enter, with Shift+Enter kept as a new line', () => {
    const onSend = jest.fn();
    render(<Composer conversationId="c1" onSend={onSend} />);
    const input = screen.getByRole('textbox', { name: 'Message' });

    fireEvent.change(input, { target: { value: 'One' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('One', []);
  });
});
