import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import OrgImagePicker from './OrgImagePicker';
import { fitAvatar } from '@/features/media/avatar';
import { fitCover } from '@/features/profile/cover';
import { saveOrgCover, saveOrgLogo } from '@/features/organization/api/orgProfile';

jest.mock('@/features/media/avatar', () => ({ fitAvatar: jest.fn() }));
jest.mock('@/features/profile/cover', () => ({ fitCover: jest.fn(), COVER_RECOMMENDED: '1200 × 300 px (4:1)' }));
jest.mock('@/features/organization/api/orgProfile', () => ({ saveOrgLogo: jest.fn(), saveOrgCover: jest.fn() }));

const LOGO = 'data:image/jpeg;base64,AAAA';
const COVER = 'data:image/jpeg;base64,BBBB';
const file = () => new File(['x'], 'pic.png', { type: 'image/png' });

describe('OrgImagePicker (banner with the logo on its edge)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (fitAvatar as jest.Mock).mockResolvedValue(LOGO);
    (fitCover as jest.Mock).mockResolvedValue(COVER);
    (saveOrgLogo as jest.Mock).mockResolvedValue({ logoUrl: LOGO, coverUrl: null });
    (saveOrgCover as jest.Mock).mockResolvedValue({ logoUrl: null, coverUrl: COVER });
  });

  it('shows a drop area for the banner and the initials for the logo when there are no pictures', () => {
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={null} onChange={jest.fn()} />);
    expect(screen.getByRole('button', { name: /Add a cover banner/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Logo placeholder' })).toHaveTextContent('AL');
    expect(screen.getByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove logo' })).not.toBeInTheDocument();
  });

  it('resizes, saves the logo straight away and reports the result', async () => {
    const onChange = jest.fn();
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Upload a logo file'), { target: { files: [file()] } });

    await waitFor(() => expect(saveOrgLogo).toHaveBeenCalledWith(LOGO));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ logoUrl: LOGO, coverUrl: null }));
  });

  it('does the same for the banner', async () => {
    const onChange = jest.fn();
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Upload a cover banner file'), { target: { files: [file()] } });

    await waitFor(() => expect(saveOrgCover).toHaveBeenCalledWith(COVER));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ logoUrl: null, coverUrl: COVER }));
  });

  it('takes a picture dragged onto the banner', async () => {
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={null} onChange={jest.fn()} />);
    const zone = screen.getByRole('button', { name: /Add a cover banner/ }).parentElement as HTMLElement;
    fireEvent.drop(zone, { dataTransfer: { files: [file()] } });

    await waitFor(() => expect(saveOrgCover).toHaveBeenCalledWith(COVER));
  });

  it('has Change and Remove on a filled banner, and Remove saves null', async () => {
    (saveOrgCover as jest.Mock).mockResolvedValue({ logoUrl: null, coverUrl: null });
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={COVER} onChange={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Change banner' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove banner' }));
    await waitFor(() => expect(saveOrgCover).toHaveBeenCalledWith(null));
  });

  it('removes the logo by saving null', async () => {
    (saveOrgLogo as jest.Mock).mockResolvedValue({ logoUrl: null, coverUrl: null });
    render(<OrgImagePicker name="Acme Labs" logoUrl={LOGO} coverUrl={null} onChange={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Change logo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    await waitFor(() => expect(saveOrgLogo).toHaveBeenCalledWith(null));
  });

  it('says why a picture was refused and keeps the old one', async () => {
    (fitAvatar as jest.Mock).mockRejectedValue(new Error('That file is too large. Choose an image under 8 MB.'));
    const onChange = jest.fn();
    render(<OrgImagePicker name="Acme Labs" logoUrl={LOGO} coverUrl={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Upload a logo file'), { target: { files: [file()] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('too large');
    expect(saveOrgLogo).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('in the design preview, nothing is sent to the server', async () => {
    const onChange = jest.fn();
    render(<OrgImagePicker name="Acme Labs" logoUrl={null} coverUrl={null} onChange={onChange} preview />);
    fireEvent.change(screen.getByLabelText('Upload a logo file'), { target: { files: [file()] } });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ logoUrl: LOGO, coverUrl: null }));
    expect(saveOrgLogo).not.toHaveBeenCalled();
  });
});
