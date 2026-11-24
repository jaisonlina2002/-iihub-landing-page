import { act, fireEvent, render, screen } from '@testing-library/react';

import ExportResumeDialog, { MIN_PREPARING_MS } from './ExportResumeDialog';

const mockFetchPublishedPosts = jest.fn();
jest.mock('@/features/profile/api/activity', () => ({
  ...jest.requireActual('@/features/profile/api/activity'),
  fetchPublishedPosts: (...args: unknown[]) => mockFetchPublishedPosts(...args),
}));

const renderResumePdf = jest.fn();
jest.mock('@/features/profile/resumePdf', () => ({
  ...jest.requireActual('@/features/profile/resumePdf'),
  renderResumePdf: (...args: unknown[]) => renderResumePdf(...args),
}));

const me = {
  username: 'asha', location: '', about: '', avatarUrl: '', coverUrl: '', personas: [],
  dateOfBirth: '',
  education: [], experience: [], skills: [], languages: [], certifications: [], linkedin: '', portfolio: '',
};

describe('Export as PDF: choose a template, wait, download', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    renderResumePdf.mockReset().mockResolvedValue(new Blob(['%PDF-'], { type: 'application/pdf' }));
    mockFetchPublishedPosts.mockReset().mockResolvedValue([
      { kind: 'published', postId: 'p1', title: 'Soil rover', postType: 'ug_stem_project', at: '2026-10-30T10:00:00Z' },
    ]);
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:resume';
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  });
  afterEach(() => jest.useRealTimers());

  it('starts on the three templates, with the first chosen', () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    const group = screen.getByRole('radiogroup', { name: 'Template' });
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /Classic/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Modern/ }));
    expect(screen.getByRole('radio', { name: /Modern/ })).toBeChecked();
  });

  it('shows a waiting message, then offers the download once the PDF is ready', async () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('radio', { name: /Bold/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));

    expect(screen.getByRole('status')).toHaveTextContent('Preparing your Bold resume');
    expect(screen.getByRole('status')).toHaveTextContent('Gathering your profile…');
    expect(screen.queryByRole('link', { name: /Download PDF/ })).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Laying out your experience and education…');
    expect(screen.queryByRole('link', { name: /Download PDF/ })).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS);
    });
    const download = screen.getByRole('link', { name: /Download PDF/ });
    expect(download).toHaveAttribute('href', 'blob:resume');
    expect(download).toHaveAttribute('download', 'asha-resume-bold.pdf');
    expect(renderResumePdf).toHaveBeenCalledWith(expect.objectContaining({ name: 'Asha Rao' }), 'bold');
  });

  it('offers a Preview that opens the finished PDF in a new tab, next to Download', async () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));
    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS + 100);
    });
    const preview = screen.getByRole('link', { name: 'Preview' });
    expect(preview).toHaveAttribute('href', 'blob:resume');
    expect(preview).toHaveAttribute('target', '_blank');
    expect(preview).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByRole('link', { name: /Download PDF/ })).toBeInTheDocument();
  });

  it('adds the person\'s published posts as one section only when they tick it', async () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    // Nothing is read until it is asked for.
    expect(mockFetchPublishedPosts).not.toHaveBeenCalled();

    const box = screen.getByRole('checkbox', { name: /Projects and posts I published/ });
    await act(async () => {
      fireEvent.click(box);
    });
    expect(mockFetchPublishedPosts).toHaveBeenCalledTimes(1);
    expect(box).toBeChecked();
    expect(screen.getByText(/Your 1 newest published post/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));
    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS + 100);
    });
    const posts = (renderResumePdf.mock.calls[0][0] as { i2hubPosts: { title: string; org: string }[] }).i2hubPosts;
    expect(posts).toEqual([expect.objectContaining({ title: 'Soil rover', org: 'UG STEM Project' })]);
  });

  it('leaves the section out when it is not ticked, and shows endorsements and mentor appreciation as not available yet', async () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: /Endorsements/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Mentor appreciation/ })).toBeDisabled();
    expect(screen.getAllByText('Coming soon')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));
    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS + 100);
    });
    expect((renderResumePdf.mock.calls[0][0] as { i2hubPosts: unknown[] }).i2hubPosts).toEqual([]);
  });

  it('says so, and stays unticked, when the person has no published posts or they cannot be read', async () => {
    mockFetchPublishedPosts.mockResolvedValueOnce([]);
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    const box = screen.getByRole('checkbox', { name: /Projects and posts I published/ });
    await act(async () => {
      fireEvent.click(box);
    });
    expect(screen.getByText('You have not published any posts yet.')).toBeInTheDocument();
    expect(box).not.toBeChecked();
  });

  it('lets the person choose another template after it is ready', async () => {
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));
    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS + 100);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change template' }));
    expect(screen.getByRole('radiogroup', { name: 'Template' })).toBeInTheDocument();
  });

  it('says so, and offers another try, when the PDF cannot be made', async () => {
    renderResumePdf.mockRejectedValue(new Error('boom'));
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }));
    await act(async () => {
      jest.advanceTimersByTime(MIN_PREPARING_MS + 100);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('We could not make the PDF');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('closes with Escape and with the close button', () => {
    const onClose = jest.fn();
    render(<ExportResumeDialog me={me} fullName="Asha Rao" onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close export' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
