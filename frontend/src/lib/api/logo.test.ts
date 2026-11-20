import { deleteLogo, getLogoStatus, uploadLogo, LOGO_MAX_BYTES } from './logo';

const reply = (status: number, body?: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body ?? null),
  }) as Promise<Response>;

describe('logo client', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('reads the status; 404 means "not set", not an error', async () => {
    fetchMock.mockReturnValueOnce(reply(404));
    expect(await getLogoStatus()).toEqual({ status: 'not_set' });

    fetchMock.mockReturnValueOnce(reply(200, { status: 'pending', fileName: 'logo.png' }));
    expect(await getLogoStatus()).toEqual({ status: 'pending', fileName: 'logo.png' });
  });

  it('uploads with credentials and the FormData body', async () => {
    fetchMock.mockReturnValueOnce(reply(201, { status: 'pending' }));
    const file = new File(['x'], 'logo.png', { type: 'image/png' });

    await expect(uploadLogo(file)).resolves.toEqual({ status: 'pending' });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/org\/logo$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(fetchMock.mock.calls[0][1].body).toBeInstanceOf(FormData);
  });

  it('passes the server’s message through on a refusal', async () => {
    fetchMock.mockReturnValueOnce(reply(422, { message: 'That file failed the security scan and was not accepted.' }));
    const file = new File(['x'], 'logo.png', { type: 'image/png' });

    await expect(uploadLogo(file)).rejects.toMatchObject({
      message: 'That file failed the security scan and was not accepted.',
    });
  });

  it('uses the safe fallback for 403 instead of the server body', async () => {
    fetchMock.mockReturnValueOnce(reply(403, { message: 'internal reason' }));
    const file = new File(['x'], 'logo.png', { type: 'image/png' });

    await expect(uploadLogo(file)).rejects.toMatchObject({
      message: 'This page is for organisation and institution admins.',
    });
  });

  it('names a network failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(getLogoStatus()).rejects.toMatchObject({
      message: 'Cannot reach the server. Check your connection.',
    });
  });

  it('deletes without a body', async () => {
    fetchMock.mockReturnValueOnce(reply(204));
    await expect(deleteLogo()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'DELETE', credentials: 'include' });
  });

  it('caps size at 2 MB, matching the server', () => {
    expect(LOGO_MAX_BYTES).toBe(2 * 1024 * 1024);
  });
});
