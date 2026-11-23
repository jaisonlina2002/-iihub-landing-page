import { BadRequestException } from '@nestjs/common';

import { POST_IMAGE_MESSAGES, PostImagesService } from './post-images.service';

const USER = '11111111-1111-4111-8111-111111111111';
const POST = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `aaaaaaa${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;

/** Just enough of Prisma: media_assets and post_images in memory. */
function fakes(assets: Array<{ id: string; ownerUserId: string; purpose: string; status: string }>) {
  const assetRows = assets.map((a) => ({ ...a, version: 1, widths: [480, 960, 1600], width: 2000, height: 1500, altText: null as string | null }));
  let images: Array<{ postId: string; position: number; assetId: string; caption: string | null }> = [];
  const prisma = {
    mediaAsset: {
      findMany: async ({ where }: { where: { id: { in: string[] }; ownerUserId: string; purpose: string; status: string } }) =>
        assetRows
          .filter((a) => where.id.in.includes(a.id) && a.ownerUserId === where.ownerUserId && a.purpose === where.purpose && a.status === where.status)
          .map((a) => ({ id: a.id, postImage: images.find((i) => i.assetId === a.id) ?? null })),
      update: async ({ where, data }: { where: { id: string }; data: { altText: string | null } }) =>
        Object.assign(assetRows.find((a) => a.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: { status: string } }) => {
        for (const a of assetRows) if (where.id.in.includes(a.id)) Object.assign(a, data);
        return { count: 1 };
      },
    },
    postImage: {
      findMany: async ({ where }: { where: { postId: string | { in: string[] } } }) => {
        const wanted = typeof where.postId === 'string' ? [where.postId] : where.postId.in;
        return images
          .filter((i) => wanted.includes(i.postId))
          .sort((a, b) => a.position - b.position)
          .map((i) => ({ ...i, asset: assetRows.find((a) => a.id === i.assetId)! }))
          .filter((i) => i.asset.status === 'ready');
      },
      deleteMany: async ({ where }: { where: { postId: string } }) => {
        images = images.filter((i) => i.postId !== where.postId);
      },
      createMany: async ({ data }: { data: typeof images }) => {
        images.push(...data);
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  };
  const access = { findManageablePost: async () => ({ id: POST }) };
  const service = new PostImagesService(prisma as never, access as never, { publicBaseUrl: 'https://media.test', incomingDir: '' });
  return { service, assetRows };
}

describe('PostImagesService', () => {
  const mine = (n: number) => ({ id: id(n), ownerUserId: USER, purpose: 'post-image', status: 'ready' });

  it('saves pictures in order with captions and alt text, and lists them with display links', async () => {
    const { service } = fakes([mine(1), mine(2)]);
    const saved = await service.set(USER, POST, [
      { assetId: id(2), caption: '  Team photo  ', altText: 'Five people at a demo table' },
      { assetId: id(1) },
    ]);
    expect(saved.map((i) => i.assetId)).toEqual([id(2), id(1)]);
    expect(saved[0]).toMatchObject({ position: 0, caption: 'Team photo', altText: 'Five people at a demo table' });
    expect(saved[0].url).toBe(`https://media.test/post-images/aa/aa/${id(2)}/1/960.webp`);
    expect(Object.keys(saved[0].urls)).toEqual(['480', '960', '1600']);
  });

  it('refuses more than 5, duplicates, and pictures that are not the caller’s ready post images', async () => {
    const { service } = fakes([mine(1), mine(2), { ...mine(3), ownerUserId: 'someone-else' }, { ...mine(4), status: 'pending' }, { ...mine(5), purpose: 'avatar' }]);
    await expect(service.set(USER, POST, [1, 1, 1, 1, 1, 1].map(() => ({ assetId: id(1) })))).rejects.toThrow(POST_IMAGE_MESSAGES.TOO_MANY);
    await expect(service.set(USER, POST, [{ assetId: id(1) }, { assetId: id(1) }])).rejects.toThrow(POST_IMAGE_MESSAGES.DUPLICATE);
    for (const n of [3, 4, 5]) {
      await expect(service.set(USER, POST, [{ assetId: id(n) }])).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(service.set(USER, POST, [{ assetId: id(1), caption: 'x'.repeat(201) }])).rejects.toThrow(
      POST_IMAGE_MESSAGES.CAPTION_TOO_LONG,
    );
  });

  it('releases pictures taken off the post so the worker removes their files', async () => {
    const { service, assetRows } = fakes([mine(1), mine(2)]);
    await service.set(USER, POST, [{ assetId: id(1) }, { assetId: id(2) }]);
    await service.set(USER, POST, [{ assetId: id(2) }]);
    expect(assetRows.find((a) => a.id === id(1))!.status).toBe('deleted');
    expect((await service.imagesFor([POST])).get(POST)!.map((i) => i.assetId)).toEqual([id(2)]);
  });
});
