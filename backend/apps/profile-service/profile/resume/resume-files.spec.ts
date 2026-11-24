import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { UnavailableKeyProvider } from '../../../media-service/media-store/key-provider';
import { LocalMediaBackend, MediaStore } from '../../../media-service/media-store/media-store';
import { ResumeFileBackfillService } from './resume-file-backfill.service';
import { readResumeContent, resumePath } from './resume-files';

const USER = '11111111-1111-4111-8111-111111111111';

describe('resume files in the media store', () => {
  let root: string;
  let store: MediaStore;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'resume-'));
    const backend = new LocalMediaBackend(root);
    await backend.ensureLayout();
    store = new MediaStore(backend, new UnavailableKeyProvider('off'), { refuseUploadsAtRatio: 0.9, encrypt: false });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('lives at documents/resumes/<ab>/<cd>/<ref>', () => {
    expect(resumePath('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBe(
      'documents/resumes/3f/a8/3fa85f64-5717-4562-b3fc-2c963f66afa6',
    );
  });

  it('reads from the store when the row names a file, else from the old in-row copy', async () => {
    const ref = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
    await store.put(resumePath(ref), Buffer.from('from the store'));
    expect(Buffer.from(await readResumeContent(store, { storageRef: ref, content: null })).toString()).toBe('from the store');
    expect(Buffer.from(await readResumeContent(store, { storageRef: null, content: Buffer.from('old row') })).toString()).toBe(
      'old row',
    );
    await expect(readResumeContent(store, { storageRef: null, content: null })).rejects.toThrow(/no longer available/);
  });

  it('moves old in-database resumes into the store, once', async () => {
    const rows = [{ userId: USER, content: Buffer.from('pdf') as Buffer | null, storageRef: null as string | null }];
    const prisma = {
      userResume: {
        findMany: async () => rows.filter((r) => r.storageRef === null && r.content !== null).map((r) => ({ userId: r.userId, content: r.content })),
        updateMany: async ({ where, data }: { where: { userId: string; storageRef: null }; data: { storageRef: string; content: null } }) => {
          const row = rows.find((r) => r.userId === where.userId && r.storageRef === null);
          if (!row) return { count: 0 };
          Object.assign(row, data);
          return { count: 1 };
        },
      },
    };
    const backfill = new ResumeFileBackfillService(prisma as never, store);
    expect(await backfill.run()).toBe(1);
    expect(rows[0].content).toBeNull();
    expect((await store.readBuffer(resumePath(rows[0].storageRef!))).toString()).toBe('pdf');
    expect(await backfill.run()).toBe(0);
  });
});
