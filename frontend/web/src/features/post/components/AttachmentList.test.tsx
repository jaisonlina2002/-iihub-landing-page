import { render, screen } from '@testing-library/react';

import AttachmentList from './AttachmentList';

/**
 * The Code & Document Hub's file list: the documents a person uploaded, with
 * their kind and size, and a download for the ones a scanner has cleared.
 */
describe('AttachmentList', () => {
  const files = [
    { id: 'a1', fileName: 'prototype.png', contentType: 'image/png', sizeBytes: 250000, clean: true },
    { id: 'a2', fileName: 'schematics.pdf', contentType: 'application/pdf', sizeBytes: 2048, clean: true },
    { id: 'a3', fileName: 'waiting.zip', contentType: 'application/zip', sizeBytes: 900, clean: false },
  ];

  it('names each file, its kind and its size', () => {
    render(<AttachmentList postId="p1" files={files} />);
    const list = screen.getByRole('list', { name: 'Files' });
    expect(list).toHaveTextContent('schematics.pdf');
    expect(list).toHaveTextContent('PDF document');
    expect(list).toHaveTextContent('2 KB');
    expect(list).toHaveTextContent('ZIP archive');
  });

  it('links a file a scanner has cleared to the attachments endpoint', () => {
    render(<AttachmentList postId="p1" files={files} />);
    expect(screen.getByRole('link', { name: /schematics\.pdf/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/attachments\/a2\/file$/),
    );
  });

  it('lists a pending file for a reader with neutral loading status and no link', () => {
    render(<AttachmentList postId="p1" files={files} />);
    expect(screen.getByText('waiting.zip')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.getByText('waiting.zip').closest('a')).toBeNull();
  });

  it('lets the author open a pending file, and hides a failed file from readers', () => {
    const pending = { id: 'a4', fileName: 'own.pdf', contentType: 'application/pdf', sizeBytes: 100, clean: false };
    const failed = { id: 'a5', fileName: 'broken.pdf', contentType: 'application/pdf', sizeBytes: 100, clean: false, scanStatus: 'failed' as const };
    const { unmount } = render(<AttachmentList postId="p1" files={[pending, failed]} />);
    expect(screen.getByText('own.pdf').closest('a')).toBeNull();
    expect(screen.queryByText(/Upload failed/)).toBeNull();
    unmount();

    render(<AttachmentList postId="p1" files={[pending, failed]} isAuthor />);
    expect(screen.getByRole('link', { name: /own\.pdf/i })).toBeInTheDocument();
    expect(screen.getByText('Uploading…')).toBeInTheDocument();
    expect(screen.getByText('Upload failed. Try again.')).toBeInTheDocument();
  });

  it('tells the author an infected file could not be uploaded, never links it, and hides it from readers', () => {
    const infected = { id: 'a6', fileName: 'bad.pdf', contentType: 'application/pdf', sizeBytes: 100, clean: false, scanStatus: 'infected' as const };
    const { unmount } = render(<AttachmentList postId="p1" files={[infected]} />);
    expect(screen.queryByText('bad.pdf')).toBeNull();
    unmount();

    render(<AttachmentList postId="p1" files={[infected]} isAuthor />);
    expect(screen.getByText("Couldn't upload this file. Try another one.")).toBeInTheDocument();
    expect(screen.getByText('bad.pdf').closest('a')).toBeNull();
  });

  it('shows nothing at all when the post has no documents', () => {
    const { container } = render(<AttachmentList postId="p1" files={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
