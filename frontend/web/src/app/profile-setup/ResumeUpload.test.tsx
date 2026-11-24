import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import ResumeUpload from './ResumeUpload';

const docx = (name: string) => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name);

describe('setup resume upload', () => {
  it('shows each stage, prevents a second drop or removal, and reports success only at the end', async () => {
    let finish!: (value: { summary: string }) => void;
    let uploaded!: () => void;
    const onFile = jest.fn((_file: File, options: { onUploaded: () => void }) => {
      uploaded = options.onUploaded;
      return new Promise<{ summary: string }>((resolve) => { finish = resolve; });
    });
    const onRemove = jest.fn();
    render(<ResumeUpload onFile={onFile} onRemove={onRemove} stored={{
      fileName: 'previous.pdf', contentType: 'application/pdf', sizeBytes: 10, uploadedAt: '2026-01-01',
    }} />);
    expect(screen.getByText(/Only you can download or remove the file/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy notice' })).toHaveAttribute('href', '/privacy');

    fireEvent.change(screen.getByLabelText('Upload your resume'), {
      target: { files: [docx('first.docx')] },
    });
    expect(screen.getByLabelText('Upload your resume')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(await screen.findByRole('status')).toHaveTextContent('Uploading your resume...');
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    fireEvent.drop(screen.getByLabelText('Fill from your resume'), {
      dataTransfer: { files: [docx('second.docx')] },
    });
    act(() => uploaded());
    expect(screen.getByRole('status')).toHaveTextContent('Reading your resume...');
    expect(onFile).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Resume uploaded successfully!')).not.toBeInTheDocument();
    await act(async () => { finish({ summary: 'Added 1 skill.' }); });
    expect(screen.getByRole('status')).toHaveTextContent('Resume uploaded successfully!');
    expect(screen.getByRole('status')).toHaveTextContent('Your profile has been updated.');
    expect(screen.getByRole('status')).toHaveTextContent('Added 1 skill.');
  });

  it('shows a processor failure with Retry, which sends the same file again', async () => {
    const onFile = jest.fn()
      .mockRejectedValueOnce(new Error('Resume processing is temporarily unavailable. Please try again later.'))
      .mockResolvedValueOnce({ summary: '' });
    render(<ResumeUpload onFile={onFile} onRemove={jest.fn()} stored={null} />);
    const file = docx('cv.docx');
    fireEvent.change(screen.getByLabelText('Upload your resume'), { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(screen.getByLabelText('Upload your resume')).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Resume uploaded successfully!')).toBeInTheDocument();
    expect(onFile.mock.calls[1][0]).toBe(file);
  });

  it('rejects a text file without calling the upload API', async () => {
    const onFile = jest.fn();
    render(<ResumeUpload onFile={onFile} onRemove={jest.fn()} stored={null} />);
    fireEvent.change(screen.getByLabelText('Upload your resume'), {
      target: { files: [new File(['resume'], 'cv.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload a PDF or Word');
    expect(onFile).not.toHaveBeenCalled();
  });
});
