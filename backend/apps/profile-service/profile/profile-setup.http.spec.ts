// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import JSZip from 'jszip';
import request from 'supertest';
import { App } from 'supertest/types';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { AuthModule } from '../../identity-service/auth/auth.module';
import { SessionService } from '../../identity-service/auth/session/session.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { ProfileModule } from './profile.module';
import { ResumeScanService } from './resume/resume-scan.service';

const describeStack = describeWithDatabaseAndRedis('Profile setup');

/**
 * M2-4-05 end to end over HTTP: the three profile-setup steps behind the
 * session guard, save + reload, the username uniqueness / 30-day rules and
 * boundary validation - real Postgres, no mocks.
 */
describeStack('Profile setup (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;

  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  const A_EMAIL = `profile-a-${suffix}@iihub.test`;
  const A_USERNAME = `profa${suffix}`;
  const B_EMAIL = `profile-b-${suffix}@iihub.test`;
  const B_USERNAME = `profb${suffix}`;
  const C_EMAIL = `profile-c-${suffix}@iihub.test`;
  const C_USERNAME = `profc${suffix}`;
  const PASSWORD = 'ProfilePass@123';

  let tokenA = '';
  let tokenB = '';
  let tokenC = '';
  let userIdA = '';

  const as = (token: string) => ({
    get: (path: string) =>
      request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${token}`),
    delete: (path: string) =>
      request(app.getHttpServer())
        .delete(path)
        .set('Authorization', `Bearer ${token}`),
    put: (path: string, body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .put(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    upload: (path: string, buffer: Buffer, filename: string) =>
      request(app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .attach('resume', buffer, filename),
  });

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'profile-setup-spec-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        ProfileModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(REDIS_CLIENT);

    const make = async (email: string, username: string) =>
      prisma.user.upsert({
        where: { email },
        update: { passwordHash: bcrypt.hashSync(PASSWORD, 10) },
        create: {
          fullName: username,
          firstName: username,
          lastName: 'Tester',
          username,
          email,
          passwordHash: bcrypt.hashSync(PASSWORD, 10),
          accountRole: ['student'],
          consentAt: new Date(),
          accountState: 'active',
          emailVerified: true,
        },
      });

    const userA = await make(A_EMAIL, A_USERNAME);
    userIdA = userA.id;
    const userB = await make(B_EMAIL, B_USERNAME);
    const userC = await make(C_EMAIL, C_USERNAME);

    // Mint the sessions directly instead of POSTing /auth/login: the login
    // bucket is 5/min per IP and shared with every suite running in parallel,
    // so an HTTP login here would both get rate limited and disturb the
    // suites that assert on those counters.
    const sessions = app.get(SessionService, { strict: false });
    tokenA = (await sessions.createSession(userA.id)).accessToken;
    tokenB = (await sessions.createSession(userB.id)).accessToken;
    tokenC = (await sessions.createSession(userC.id)).accessToken;
  }, 60000);

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [A_EMAIL, B_EMAIL, C_EMAIL] } },
    });
    await redis.quit();
    await app.close();
  });

  it('privacy: saved from the account page, with its own route and rules', async () => {
    const fresh = await as(tokenB).get('/api/profile/privacy').expect(200);
    expect(fresh.body).toEqual({
      visibility: 'public',
      visibilityAudience: [],
      visibilityPeople: [],
      hideContactInfo: true,
      allowAlertMatching: true,
    });

    const custom = await as(tokenB)
      .put('/api/profile/privacy', {
        visibility: 'custom',
        visibilityAudience: ['college', 'work', 'college'],
        visibilityPeople: ['@Ravi.S', 'ravi.s'],
        hideContactInfo: false,
      })
      .expect(200);
    expect(custom.body).toEqual({
      visibility: 'custom',
      visibilityAudience: ['college', 'work'],
      visibilityPeople: ['ravi.s'],
      hideContactInfo: false,
      allowAlertMatching: true,
    });
    expect(
      (await as(tokenB).get('/api/profile/privacy').expect(200)).body,
    ).toEqual(custom.body);

    // One control on its own leaves the rest alone.
    const toggled = await as(tokenB)
      .put('/api/profile/privacy', { hideContactInfo: true })
      .expect(200);
    expect(toggled.body).toMatchObject({
      visibility: 'custom',
      visibilityAudience: ['college', 'work'],
    });

    // Whether others' alerts may use this profile is its own switch, saved apart from the rest.
    const matching = await as(tokenB).put('/api/profile/privacy', { allowAlertMatching: false }).expect(200);
    expect(matching.body).toMatchObject({ visibility: 'custom', allowAlertMatching: false });
    await as(tokenB).put('/api/profile/privacy', { allowAlertMatching: 'yes' }).expect(400);
    await as(tokenB).put('/api/profile/privacy', { allowAlertMatching: true }).expect(200);

    // Going private clears the audience.
    const priv = await as(tokenB)
      .put('/api/profile/privacy', { visibility: 'private' })
      .expect(200);
    expect(priv.body).toMatchObject({
      visibility: 'private',
      visibilityAudience: [],
      visibilityPeople: [],
    });

    // Rules.
    for (const body of [
      { visibility: 'friends' },
      { visibility: 'college_only' },
      { visibility: 'custom', visibilityAudience: ['neighbours'] },
      { visibility: 'custom', visibilityAudience: [], visibilityPeople: [] },
      { visibilityPeople: ['not a username!'] },
      { hideContactInfo: 'yes' },
    ]) {
      await as(tokenB).put('/api/profile/privacy', body).expect(400);
    }

    // Step 3 no longer takes visibility.
    await as(tokenB)
      .put('/api/profile/setup/step-3', { visibility: 'public' })
      .expect(400);

    // Only with a session.
    await request(app.getHttpServer()).get('/api/profile/privacy').expect(401);
    await request(app.getHttpServer())
      .put('/api/profile/privacy')
      .send({})
      .expect(401);
  });

  describe('resume (POST/GET/DELETE /api/profile/resume)', () => {
    const RESUME = [
      'Arjun Kumar',
      'EDUCATION',
      'B.E. Computer Science, PSG College of Technology, Aug 2017 - May 2021, 8.7 CGPA',
      'EXPERIENCE',
      'Software Engineer, Infosys, Jul 2021 - Present',
      'SKILLS',
      'Java, SQL, AWS',
    ].join('\n');

    async function docx(text: string): Promise<Buffer> {
      const zip = new JSZip();
      zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      zip.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${text.split('\n').map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
      return zip.generateAsync({ type: 'nodebuffer' });
    }

    it('needs a session', async () => {
      await request(app.getHttpServer())
        .post('/api/profile/resume')
        .attach('resume', await docx(RESUME), 'cv.docx')
        .expect(401);
    });

    it('rejects a text resume', async () => {
      await as(tokenA)
        .upload('/api/profile/resume', Buffer.from(RESUME), 'cv.txt')
        .expect(400);
    });

    it('returns the fields found in the resume and saves them without overwriting manual details', async () => {
      const resumeFile = await docx(RESUME);
      const before = await as(tokenA).get('/api/profile/setup').expect(200);

      const res = await as(tokenA)
        .upload('/api/profile/resume', resumeFile, 'cv.docx')
        .expect(200);

      expect(res.body.education[0]).toMatchObject({
        level: 'bachelor',
        startMonth: 8,
        endYear: 2021,
      });
      expect(res.body.experience[0]).toMatchObject({
        title: 'Software Engineer',
        organisation: 'Infosys',
        startMonth: 7,
      });
      expect(res.body.skills).toEqual(['Java', 'SQL', 'AWS']);
      expect(res.body.applied).toMatchObject({ education: 1, experience: 1, skills: 3 });

      const after = await as(tokenA).get('/api/profile/setup').expect(200);
      expect(after.body.education).toMatchObject([
        {
          id: expect.any(String),
          institution: 'PSG College of Technology',
          degree: 'B.E. Computer Science',
          grade: '8.7 CGPA',
          startMonth: 8,
          startYear: 2017,
          endMonth: 5,
          endYear: 2021,
        },
      ]);
      expect(after.body.experience).toMatchObject([
        {
          id: expect.any(String),
          organisation: 'Infosys',
          title: 'Software Engineer',
          startMonth: 7,
          startYear: 2021,
        },
      ]);
      expect(after.body.skills).toEqual(['Java', 'SQL', 'AWS']);
      expect(after.body).toMatchObject({
        location: before.body.location,
        about: before.body.about,
        linkedin: before.body.linkedin,
        portfolio: before.body.portfolio,
      });

      const again = await as(tokenA)
        .upload('/api/profile/resume', resumeFile, 'cv.docx')
        .expect(200);
      expect(again.body.applied).toMatchObject({ education: 0, experience: 0, skills: 0 });
      const reloaded = await as(tokenA).get('/api/profile/setup').expect(200);
      expect(reloaded.body.education).toHaveLength(1);
      expect(reloaded.body.experience).toHaveLength(1);
      expect(reloaded.body.skills).toEqual(['Java', 'SQL', 'AWS']);
    });

    it('stores the file for its owner, replaces it on a second upload, and deletes it', async () => {
      await as(tokenA).delete('/api/profile/resume').expect(204);
      expect(
        (await as(tokenA).get('/api/profile/resume').expect(200)).body,
      ).toEqual({ file: null });
      await as(tokenA).get('/api/profile/resume/file').expect(404);

      const original = await docx(RESUME);
      const first = await as(tokenA)
        .upload('/api/profile/resume', original, 'cv.docx')
        .expect(200);
      expect(first.body.file).toMatchObject({
        fileName: 'cv.docx',
        sizeBytes: original.length,
        scanStatus: 'pending',
      });
      // Not served until the background scan (async container) clears it.
      await as(tokenA).get('/api/profile/resume/file').expect(409);
      await app.get(ResumeScanService).scanDue(500, [userIdA]);
      expect((await as(tokenA).get('/api/profile/resume').expect(200)).body.file.scanStatus).toBe('clean');

      const file = await as(tokenA)
        .get('/api/profile/resume/file')
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(file.headers['content-type']).toMatch(/^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/);
      expect(file.headers['content-disposition']).toMatch(/attachment/);
      expect(file.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(file.body)).toEqual(original);

      // someone else sees none of it
      expect(
        (await as(tokenB).get('/api/profile/resume').expect(200)).body,
      ).toEqual({ file: null });
      await as(tokenB).get('/api/profile/resume/file').expect(404);

      // a new upload replaces the old one
      await as(tokenA)
        .upload(
          '/api/profile/resume',
          await docx(`${RESUME}\nPython`),
          'cv-2.docx',
        )
        .expect(200);
      const info = await as(tokenA).get('/api/profile/resume').expect(200);
      expect(info.body.file.fileName).toBe('cv-2.docx');

      await as(tokenA).delete('/api/profile/resume').expect(204);
      await as(tokenA).get('/api/profile/resume/file').expect(404);
    });

    it('keeps nothing when the file is refused', async () => {
      await as(tokenB)
        .upload(
          '/api/profile/resume',
          Buffer.from([0x89, 0x50, 0x4e, 0x47]),
          'cv.png',
        )
        .expect(400);
      expect(
        (await as(tokenB).get('/api/profile/resume').expect(200)).body,
      ).toEqual({ file: null });
    });

    it('refuses an unsupported file with a plain message', async () => {
      const res = await as(tokenA)
        .upload(
          '/api/profile/resume',
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]),
          'cv.png',
        )
        .expect(400);
      expect(res.body.message).toMatch(/PDF, Word/);
    });

    it('answers 400 when no file is sent', async () => {
      await request(app.getHttpServer())
        .post('/api/profile/resume')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(400);
    });

    it('answers 413 for a file over 5 MB', async () => {
      await as(tokenA)
        .upload(
          '/api/profile/resume',
          Buffer.alloc(5 * 1024 * 1024 + 1024, 65),
          'cv.txt',
        )
        .expect(413);
    });
  });

  it('rejects every profile route without a session', async () => {
    await request(app.getHttpServer()).get('/api/profile/setup').expect(401);
    await request(app.getHttpServer())
      .put('/api/profile/setup/step-1')
      .send({ location: 'Kochi' })
      .expect(401);
  });

  it('a fresh account reloads the step defaults (TC_AUTH_016 profile reload)', async () => {
    const res = await as(tokenC).get('/api/profile/setup').expect(200);

    expect(res.body).toMatchObject({
      username: C_USERNAME,
      location: null,
      about: null,
      personas: ['student'],
      education: [],
      experience: [],
      skills: [],
      languages: [],
      linkedin: null,
      portfolio: null,
    });
  });

  it('step 1 saves About-you fields and reloads them', async () => {
    const saved = await as(tokenA)
      .put('/api/profile/setup/step-1', {
        location: 'Kochi, Kerala',
        about: 'Second-year CSE student who builds web apps.',
        personas: ['student', 'freelancer'],
      })
      .expect(200);

    expect(saved.body).toMatchObject({
      location: 'Kochi, Kerala',
      about: 'Second-year CSE student who builds web apps.',
      personas: ['student', 'freelancer'],
    });

    const reloaded = await as(tokenA).get('/api/profile/setup').expect(200);
    expect(reloaded.body).toMatchObject({
      location: 'Kochi, Kerala',
      personas: ['student', 'freelancer'],
    });
  });

  it('the cover: a built-in cover can be saved, reloaded and removed; a new base64 image or an outside link is refused', async () => {
    const preset = await as(tokenA)
      .put('/api/profile/cover', { cover: 'preset:ocean' })
      .expect(200);
    expect(preset.body).toEqual({ coverUrl: 'preset:ocean' });
    expect(
      (await as(tokenA).get('/api/profile/setup').expect(200)).body.coverUrl,
    ).toBe('preset:ocean');

    // Images are uploaded through /api/media/images; a new base64 image is
    // no longer stored in the database (media storage design).
    const image = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    const refused = await as(tokenA).put('/api/profile/cover', { cover: image }).expect(400);
    expect(refused.body.message).toBe('Please upload the image again.');

    for (const bad of [
      'https://example.org/c.png',
      'javascript:alert(1)',
      'preset:Bad Name',
      'data:text/html;base64,AAAA',
      42,
    ]) {
      await as(tokenA).put('/api/profile/cover', { cover: bad }).expect(400);
    }

    // Another person's cover is theirs alone.
    expect(
      (await as(tokenB).get('/api/profile/setup').expect(200)).body.coverUrl,
    ).toBeNull();

    // An empty value goes back to the default cover.
    expect(
      (await as(tokenA).put('/api/profile/cover', { cover: '' }).expect(200))
        .body,
    ).toEqual({ coverUrl: null });
    await request(app.getHttpServer())
      .put('/api/profile/cover')
      .send({ cover: 'preset:ocean' })
      .expect(401);
  });

  it('step 1 validates username, personas and About-me length', async () => {
    await as(tokenA)
      .put('/api/profile/setup/step-1', { username: 'ab' })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-1', { personas: ['college_admin'] })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-1', { about: 'x'.repeat(3001) })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-1', { unknownField: 1 })
      .expect(400);
  });

  it('a second person cannot take the same username, and the live check reflects it', async () => {
    // A takes a new handle.
    const newHandle = `handle${suffix}`;
    await as(tokenA)
      .put('/api/profile/setup/step-1', { username: newHandle })
      .expect(200);

    // B sees it as taken; A still sees their own handle as available.
    const forB = await as(tokenB)
      .get(`/api/profile/username-available?username=${newHandle}`)
      .expect(200);
    expect(forB.body.available).toBe(false);

    const forA = await as(tokenA)
      .get(`/api/profile/username-available?username=${newHandle}`)
      .expect(200);
    expect(forA.body.available).toBe(true);

    // B trying to save it gets a conflict, and A's row is unchanged.
    await as(tokenB)
      .put('/api/profile/setup/step-1', { username: newHandle })
      .expect(409);

    const row = await prisma.user.findUnique({ where: { id: userIdA } });
    expect(row?.username).toBe(newHandle);
    expect(row?.usernameChangedAt).not.toBeNull();
  });

  it('the username can change only once per 30 days', async () => {
    // Previous tests already spent A's one change - clear the stamp so this
    // case starts from a virgin account.
    await prisma.user.update({
      where: { id: userIdA },
      data: { usernameChangedAt: null },
    });

    const first = `once${suffix}`;
    await as(tokenA)
      .put('/api/profile/setup/step-1', { username: first })
      .expect(200);

    const second = await as(tokenA).put('/api/profile/setup/step-1', {
      username: `twice${suffix}`,
    });
    expect(second.status).toBe(429);

    // Re-saving the current username is not a change, so it still works.
    await as(tokenA)
      .put('/api/profile/setup/step-1', { username: first })
      .expect(200);
  });

  it('step 2 keeps several education and work entries, with their months, in order', async () => {
    const saved = await as(tokenA)
      .put('/api/profile/setup/step-2', {
        education: [
          {
            institution: 'IIT Madras',
            level: 'bachelor',
            startYear: 2016,
            startMonth: 8,
            endYear: 2020,
            endMonth: 5,
          },
          {
            institution: 'IISc',
            level: 'master',
            startYear: 2020,
            startMonth: 8,
          },
        ],
        experience: [
          {
            organisation: 'Acme Labs',
            title: 'Intern',
            startYear: 2019,
            startMonth: 6,
            endYear: 2019,
            endMonth: 8,
          },
          {
            organisation: 'Globex',
            title: 'Engineer',
            startYear: 2022,
            startMonth: 9,
          },
          { organisation: 'Initech', title: 'Lead', startYear: 2024 },
        ],
      })
      .expect(200);

    expect(saved.body.education).toHaveLength(2);
    expect(saved.body.education[0]).toMatchObject({
      institution: 'IIT Madras',
      startMonth: 8,
      endMonth: 5,
    });
    expect(saved.body.education[1]).toMatchObject({
      institution: 'IISc',
      startMonth: 8,
      endYear: null,
      endMonth: null,
    });
    expect(saved.body.experience).toHaveLength(3);
    expect(saved.body.experience[2]).toMatchObject({
      organisation: 'Initech',
      startMonth: null,
    });

    // A month outside 1-12 is refused, and so is an end before the start.
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        experience: [
          { organisation: 'X', title: 'Y', startYear: 2022, startMonth: 13 },
        ],
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        experience: [
          {
            organisation: 'X',
            title: 'Y',
            startYear: 2022,
            startMonth: 9,
            endYear: 2022,
            endMonth: 2,
          },
        ],
      })
      .expect(400);
  });

  it('step 2 keeps several education and work entries, with their months, in order', async () => {
    const saved = await as(tokenA)
      .put('/api/profile/setup/step-2', {
        education: [
          {
            institution: 'IIT Madras',
            level: 'bachelor',
            startYear: 2016,
            startMonth: 8,
            endYear: 2020,
            endMonth: 5,
          },
          {
            institution: 'IISc',
            level: 'master',
            startYear: 2020,
            startMonth: 8,
          },
        ],
        experience: [
          {
            organisation: 'Acme Labs',
            title: 'Intern',
            startYear: 2019,
            startMonth: 6,
            endYear: 2019,
            endMonth: 8,
          },
          {
            organisation: 'Globex',
            title: 'Engineer',
            startYear: 2022,
            startMonth: 9,
          },
          { organisation: 'Initech', title: 'Lead', startYear: 2024 },
        ],
      })
      .expect(200);

    expect(saved.body.education).toHaveLength(2);
    expect(saved.body.education[0]).toMatchObject({
      institution: 'IIT Madras',
      startMonth: 8,
      endMonth: 5,
    });
    expect(saved.body.education[1]).toMatchObject({
      institution: 'IISc',
      startMonth: 8,
      endYear: null,
      endMonth: null,
    });
    expect(saved.body.experience).toHaveLength(3);
    expect(saved.body.experience[2]).toMatchObject({
      organisation: 'Initech',
      startMonth: null,
    });

    // A month outside 1-12 is refused, and so is an end before the start.
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        experience: [
          { organisation: 'X', title: 'Y', startYear: 2022, startMonth: 13 },
        ],
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        experience: [
          {
            organisation: 'X',
            title: 'Y',
            startYear: 2022,
            startMonth: 9,
            endYear: 2022,
            endMonth: 2,
          },
        ],
      })
      .expect(400);
  });

  it('step 2 saves education and experience, keeps omitted blocks and rejects bad years', async () => {
    const saved = await as(tokenA)
      .put('/api/profile/setup/step-2', {
        education: [
          {
            institution: 'IIT Madras',
            level: 'bachelor',
            degree: 'CSE',
            startYear: 2018,
            endYear: 2022,
            grade: '8.9 CGPA',
          },
        ],
        experience: [
          {
            organisation: 'Acme Labs',
            title: 'Frontend intern',
            startYear: 2022,
          },
        ],
      })
      .expect(200);

    expect(saved.body.education).toEqual([
      {
        institution: 'IIT Madras',
        // Typed, not picked from the list: no page link.
        institutionId: null,
        page: null,
        level: 'bachelor',
        degree: 'CSE',
        startYear: 2018,
        startMonth: null,
        endYear: 2022,
        endMonth: null,
        grade: '8.9 CGPA',
        id: expect.any(String),
      },
    ]);
    expect(saved.body.experience).toEqual([
      {
        organisation: 'Acme Labs',
        id: expect.any(String),
        organizationId: null,
        institutionId: null,
        page: null,
        title: 'Frontend intern',
        startYear: 2022,
        startMonth: null,
        endYear: null,
        endMonth: null,
        // Experience projects (S5): linked separately, empty after a parse.
        projects: [],
      },
    ]);

    // Sending only experience keeps the education rows (hidden block).
    const kept = await as(tokenA)
      .put('/api/profile/setup/step-2', { experience: [] })
      .expect(200);
    expect(kept.body.education).toHaveLength(1);
    expect(kept.body.experience).toEqual([]);

    // Invalid values: end before start, bad level, unknown field.
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        education: [
          { institution: 'X', level: 'master', startYear: 2021, endYear: 2019 },
        ],
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-2', {
        education: [{ institution: 'X', level: 'kindergarten' }],
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-2', { experience: [{ organisation: 'X' }] })
      .expect(400);
  });

  it('step 3 saves skills, languages and links, and clears links with an empty value', async () => {
    const saved = await as(tokenA)
      .put('/api/profile/setup/step-3', {
        skills: ['React', 'react', ' TypeScript '],
        languages: [
          { name: 'Tamil', level: 'native' },
          { language: 'English', level: 'professional' },
        ],
        linkedin: 'https://www.linkedin.com/in/profile-spec',
        portfolio: 'https://example.com/portfolio',
      })
      .expect(200);

    expect(saved.body.skills).toEqual(['React', 'TypeScript']);
    expect(saved.body.languages).toEqual([
      { name: 'Tamil', level: 'native' },
      { name: 'English', level: 'professional' },
    ]);
    expect(saved.body.linkedin).toBe(
      'https://www.linkedin.com/in/profile-spec',
    );
    expect(saved.body.portfolio).toBe('https://example.com/portfolio');

    // Reload from the database.
    const reloaded = await as(tokenA).get('/api/profile/setup').expect(200);
    expect(reloaded.body.skills).toEqual(['React', 'TypeScript']);

    // An empty value clears the link; the row keeps everything else.
    const cleared = await as(tokenA)
      .put('/api/profile/setup/step-3', { linkedin: '' })
      .expect(200);
    expect(cleared.body.linkedin).toBeNull();
    expect(cleared.body.portfolio).toBe('https://example.com/portfolio');

    // Invalid values.
    await as(tokenA)
      .put('/api/profile/setup/step-3', {
        skills: Array.from({ length: 31 }, (_, i) => `skill-${i}`),
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-3', {
        languages: [{ name: 'Tamil', level: 'x'.repeat(31) }],
      })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-3', { linkedin: 'not-a-url' })
      .expect(400);
    await as(tokenA)
      .put('/api/profile/setup/step-3', {
        languages: [{ level: 'native' }],
      })
      .expect(400);
  });

  it('steps save for one person and never leak into another account', async () => {
    await as(tokenA)
      .put('/api/profile/setup/step-1', { location: 'City A' })
      .expect(200);

    const b = await as(tokenB).get('/api/profile/setup').expect(200);
    expect(b.body.location).toBeNull();
  });
});
