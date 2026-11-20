import { PostsError, createDraft, discardDraft, listDrafts, publishPost, updateDraft } from './api';
import { postTypeCode, postTypeLabel } from './types';

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => (body === null ? Promise.reject(new Error('empty')) : Promise.resolve(body)) } as Response);

describe('posts API client', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const input = { postType: 'hackathon', title: 'T', body: 'B', details: { tags: ['ev'] } };

  it('creates a draft with the session cookie and no account id', async () => {
    fetchMock.mockReturnValue(reply(201, { post: { id: 'p1' } }));
    const post = await createDraft(input);

    expect(post.id).toBe('p1');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/posts\/drafts$/);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(init.body)).toEqual(input);
  });

  it('sends the version it loaded when editing', async () => {
    fetchMock.mockReturnValue(reply(200, { post: { id: 'p1', version: 3 } }));
    await updateDraft('p1', 2, input);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/posts\/p1$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toMatchObject({ expectedVersion: 2, title: 'T' });
  });

  it('lists drafts and throws one away', async () => {
    fetchMock.mockReturnValueOnce(reply(200, { drafts: [], total: 0 })).mockReturnValueOnce(reply(204, null));
    expect(await listDrafts(5)).toEqual({ drafts: [], total: 0 });
    // First page starts at offset 0, so every later page can line up behind it.
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/posts\/drafts\?limit=5&offset=0$/);

    await expect(discardDraft('p1')).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
  });

  it('asks for the next page with the offset of how many are already shown', async () => {
    fetchMock.mockReturnValueOnce(reply(200, { drafts: [], total: 70 }));
    await listDrafts(20, 20);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/posts\/drafts\?limit=20&offset=20$/);
  });

  it('publishes and reports whether a credit was charged', async () => {
    fetchMock.mockReturnValue(reply(200, { post: { id: 'p1', status: 'published' }, charged: false }));
    expect(await publishPost('p1')).toMatchObject({ charged: false });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/posts\/p1\/publish$/);
  });

  it('carries the balance on a 402 and the missing fields on a 422', async () => {
    fetchMock.mockReturnValueOnce(reply(402, { code: 'insufficient_credits', balance: 0, message: 'No credits left to publish.' }));
    await expect(publishPost('p1')).rejects.toMatchObject({ status: 402, code: 'insufficient_credits', balance: 0 });

    fetchMock.mockReturnValueOnce(reply(422, { message: 'not complete', missing: ['title', 'body'] }));
    await expect(publishPost('p1')).rejects.toMatchObject({ status: 422, missing: ['title', 'body'] });
  });

  it('joins validation messages, and names a signed-out session and a dead network', async () => {
    fetchMock.mockReturnValueOnce(reply(400, { message: ['title too long', 'bad type'] }));
    await expect(createDraft(input)).rejects.toThrow('title too long, bad type');

    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    await expect(createDraft(input)).rejects.toThrow('Your session has ended');

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const error = await createDraft(input).catch((e) => e);
    expect(error).toBeInstanceOf(PostsError);
    expect(error.message).toMatch(/We could not reach the server/);
    expect(error.status).toBeUndefined();
  });
});

describe('post types', () => {
  it('maps the screen labels to the service codes and back', () => {
    expect(postTypeCode('Challenge/Competition')).toBe('challenge_competition');
    expect(postTypeCode('UG STEM Project')).toBe('ug_stem_project');
    expect(postTypeCode('Poem')).toBeUndefined();
    expect(postTypeLabel('lab_resource')).toBe('Lab Resource');
    expect(postTypeLabel('unknown_code')).toBe('unknown_code');
  });

  it('covers all 16 post types both ways', () => {
    const labels = ['UG STEM Project', 'PG Project', 'Thesis', 'Research Paper', 'Startup Idea', 'Startup Venture', 'Internship Opening', 'Job Opening', 'Freelance Gig', 'Problem Statement', 'Event', 'Hackathon', 'Challenge/Competition', 'Funding Opportunity', 'Lab Resource', 'Mentor Opportunity'];
    for (const label of labels) expect(postTypeLabel(postTypeCode(label)!)).toBe(label);
  });
});
