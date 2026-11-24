import { act, fireEvent, render, screen } from '@testing-library/react';

import ResumeUpload from './ResumeUpload';

const docx = (name: string) => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name);

describe('setup resume upload', () => {
  it('prevents a second drop or removal while a resume is being read', async () => {
    let finish!: (value: { summary: string; total: number }) => void;
    const onFile = jest.fn(() => new Promise<{ summary: string; total: number }>((resolve) => { finish = resolve; }));
    const onRemove = jest.fn();
    render(<ResumeUpload onFile={onFile} onRemove={onRemove} stored={{
      fileName: 'previous.txt', contentType: 'text/plain', sizeBytes: 10, uploadedAt: '2026-01-01',
    }} />);

    fireEvent.change(screen.getByLabelText('Upload your resume'), {
      target: { files: [docx('first.docx')] },
    });
    expect(screen.getByLabelText('Upload your resume')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    fireEvent.drop(screen.getByLabelText('Fill from your resume'), {
      dataTransfer: { files: [docx('second.docx')] },
    });
    await screen.findByText('Uploading and reading first.docx…');
    expect(onFile).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ summary: '1 skill', total: 1 }); });
    expect(screen.getByRole('status')).toHaveTextContent('Please check each step');
  });

  it('shows a processor failure and allows another upload', async () => {
    const onFile = jest.fn().mockRejectedValue(new Error('Resume processing is temporarily unavailable. Please try again later.'));
    render(<ResumeUpload onFile={onFile} onRemove={jest.fn()} stored={null} />);
    fireEvent.change(screen.getByLabelText('Upload your resume'), {
      target: { files: [docx('cv.docx')] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(screen.getByLabelText('Upload your resume')).toBeEnabled();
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
