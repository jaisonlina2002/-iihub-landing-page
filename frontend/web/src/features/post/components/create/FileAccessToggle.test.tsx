import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import type { AttachmentAccess } from '@/features/post/api/document-access';

import FileAccessToggle from './FileAccessToggle';

const setAttachmentAccess = jest.fn();
jest.mock('@/features/post/api/document-access', () => ({
  setAttachmentAccess: (...a: unknown[]) => setAttachmentAccess(...a),
}));

function Harness({ start = 'open' as AttachmentAccess }) {
  const [access, setAccess] = useState<AttachmentAccess>(start);
  return <FileAccessToggle postId="p1" attachmentId="a1" fileName="design.pdf" access={access} onChange={setAccess} />;
}

describe('FileAccessToggle: the author chooses who may download a file', () => {
  beforeEach(() => jest.resetAllMocks());

  it('is off by default and switches the file to on request', async () => {
    setAttachmentAccess.mockResolvedValue('on_request');
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Share design.pdf only on request' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(sw.querySelector('[aria-hidden="true"]')).toHaveClass('left-0.5');
    expect(screen.getByText(/Every reader of the post can download it/)).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(sw);
    });
    expect(setAttachmentAccess).toHaveBeenCalledWith('p1', 'a1', 'on_request');
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw.querySelector('[aria-hidden="true"]')).toHaveClass('left-[18px]');
    expect(screen.getByText(/Readers must ask you first/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'File requests' })).toHaveAttribute('href', '/document-requests');
  });

  it('puts the switch back and explains when saving fails', async () => {
    setAttachmentAccess.mockRejectedValue(new Error('Post not found.'));
    render(<Harness />);
    const sw = screen.getByRole('switch');

    await act(async () => {
      fireEvent.click(sw);
    });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent('Post not found.');
  });
});
