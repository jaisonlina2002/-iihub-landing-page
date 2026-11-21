import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import LogoCard from './LogoCard';
import {
  LOGO_MAX_BYTES,
  LogoError,
  deleteLogo,
  getLogoStatus,
  uploadLogo,
} from '@/features/organization/api/logo';

jest.mock('@/features/organization/api/logo', () => {
  const actual = jest.requireActual('@/features/organization/api/logo');
  return {
    ...actual,
    getLogoStatus: jest.fn(),
    uploadLogo: jest.fn(),
    deleteLogo: jest.fn(),
  };
});

const mockedStatus = getLogoStatus as jest.MockedFunction<typeof getLogoStatus>;
const mockedUpload = uploadLogo as jest.MockedFunction<typeof uploadLogo>;
const mockedDelete = deleteLogo as jest.MockedFunction<typeof deleteLogo>;

beforeEach(() => {
  jest.clearAllMocks();
  mockedStatus.mockResolvedValue({ status: 'not_set' });
});

const pngFile = (over: Partial<File> = {}) =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', {
    type: 'image/png',
    ...over,
  }) as File;

const pick = (file: File) => {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
};

describe('LogoCard', () => {
  it('starts as "no logo yet" with the honest stored-not-shown note', async () => {
    render(<LogoCard />);

    expect(await screen.findByRole('heading', { name: 'Page logo' })).toBeInTheDocument();
    expect(await screen.findByText(/never shown until the security scan approves it/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
  });

  it('uploads a valid file and shows the waiting-for-scan state', async () => {
    mockedUpload.mockResolvedValue({ status: 'pending' });
    render(<LogoCard />);

    await screen.findByRole('button', { name: 'Upload logo' });
    pick(pngFile());

    await waitFor(() => expect(mockedUpload).toHaveBeenCalledTimes(1));
    expect(mockedUpload.mock.calls[0][0].name).toBe('logo.png');
    expect(await screen.findByText(/Waiting for the security scan/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replace logo' })).toBeInTheDocument();
  });

  it('refuses a non-image client-side with no request going out', async () => {
    render(<LogoCard />);
    await screen.findByRole('button', { name: 'Upload logo' });

    pick(pngFile({ type: 'image/gif', name: 'logo.gif' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a PNG or JPG image.');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it(`refuses a file larger than ${LOGO_MAX_BYTES / (1024 * 1024)} MB client-side`, async () => {
    render(<LogoCard />);
    await screen.findByRole('button', { name: 'Upload logo' });

    const big = pngFile();
    Object.defineProperty(big, 'size', { value: LOGO_MAX_BYTES + 1 });
    pick(big);

    expect(await screen.findByRole('alert')).toHaveTextContent('A logo can be up to 2 MB.');
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('shows the server’s message when the upload is refused', async () => {
    mockedUpload.mockRejectedValue(new LogoError('That file failed the security scan and was not accepted.', 422));
    render(<LogoCard />);
    await screen.findByRole('button', { name: 'Upload logo' });

    pick(pngFile());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That file failed the security scan and was not accepted.',
    );
  });

  it('removes a pending logo only after the two-step confirm', async () => {
    mockedStatus.mockResolvedValue({ status: 'pending', fileName: 'logo.png' });
    mockedDelete.mockResolvedValue(undefined);
    render(<LogoCard />);

    expect(await screen.findByText(/Waiting for the security scan/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(mockedDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => expect(mockedDelete).toHaveBeenCalledTimes(1));
    // Once gone, the card offers a fresh upload.
    expect(await screen.findByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
  });

  it('says a clean logo is live, and shows the remove path', async () => {
    mockedStatus.mockResolvedValue({ status: 'clean', fileName: 'logo.png' });
    render(<LogoCard />);

    expect(await screen.findByText(/Live — your logo is on the page/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove logo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replace logo' })).toBeInTheDocument();
  });

  it('names a missing stored file honestly', async () => {
    mockedStatus.mockResolvedValue({ status: 'missing' });
    render(<LogoCard />);

    expect(await screen.findByText(/The stored logo is missing/i)).toBeInTheDocument();
  });

  it('surfaces a load failure with a retry that works', async () => {
    mockedStatus.mockRejectedValueOnce(new LogoError('Cannot reach the server. Check your connection.'));
    render(<LogoCard />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    mockedStatus.mockResolvedValueOnce({ status: 'not_set' });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
  });
});
