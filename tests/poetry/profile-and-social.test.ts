import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';

const state = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  ownerId: '',
  kind: 'user' as 'user' | 'anonymous',
}));

function wrapPglite(db: PGlite) {
  return {
    query: async (text: string, params?: unknown[]) => {
      if ((!params || params.length === 0) && text.includes(';')) {
        await db.exec(text);
        return { rows: [] };
      }
      return db.query(text, params);
    },
  };
}

vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: wrapPglite(state.db),
    withTransaction: (body: (tx: unknown) => Promise<unknown>) =>
      state.db.transaction((tx) => body(wrapPglite(tx as unknown as PGlite))),
  }),
}));
vi.mock('@/lib/config/feature-flags', () => ({ isServerPersistenceConfigured: () => true }));
vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: async (
    _request: Request,
    handler: (principal: unknown, headers: Headers) => Promise<Response>,
  ) =>
    handler(
      { ownerId: state.ownerId, kind: state.kind },
      new Headers({ 'x-test-owner': state.ownerId }),
    ),
}));

import {
  ensureAuthSchema,
  ownerIdForUser,
  registerShijingUser,
  ShijingAuthError,
} from '@/lib/server/shijing-auth';
import {
  ensureSocialSchema,
  findChatPeople,
  readSocialMedia,
  saveSocialMedia,
  socialSnapshot,
  writeSocial,
} from '@/lib/server/poetry-social';
import {
  buildImageToken,
  buildPoemCardMessage,
  buildQuoteMessage,
  buildVoiceToken,
  parseImageToken,
  parsePoemCardMessage,
  parseQuoteMessage,
  parseVoiceToken,
  summarizeSocialMessage,
} from '@/lib/poetry/social-message-format';
import {
  composeBirthdayString,
  formatRegionPair,
  inferZodiacFromBirthday,
  parseRegionSelection,
  PRESET_AVATARS,
} from '@/lib/poetry/user-profile';
import { GET as getMe, PATCH as patchProfile } from '@/app/api/auth/me/route';
import { POST as uploadAvatar } from '@/app/api/auth/avatar/route';
import { GET as getAvatar } from '@/app/api/auth/avatar/[userId]/route';

let userA: Awaited<ReturnType<typeof registerShijingUser>>;
let userB: Awaited<ReturnType<typeof registerShijingUser>>;

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://profile-social-test');
  state.db = new PGlite();
  await ensureAuthSchema(state.db as never);
  await ensureSocialSchema();
  userA = await registerShijingUser({
    username: 'linqing',
    password: 'passwordA1',
    displayName: '林清歌',
  });
  userB = await registerShijingUser({
    username: 'shenmo',
    password: 'passwordB2',
    displayName: '沈墨言',
  });
});

afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  state.ownerId = ownerIdForUser(userA.user.id);
  state.kind = 'user';
});

function cookieOf(setCookie: string) {
  return setCookie.split(';')[0]!;
}

function patchMe(body: unknown, who = userA) {
  state.ownerId = ownerIdForUser(who.user.id);
  return patchProfile(
    new Request('http://localhost/api/auth/me', {
      method: 'PATCH',
      headers: {
        cookie: cookieOf(who.setCookie),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    }),
  );
}

describe('unique poetryCode, unique nickname, rich profile, and avatar upload', () => {
  it('assigns permanent unique SJ-XXXXXX poetry codes at registration and rejects duplicate nicknames', async () => {
    expect(userA.user.poetryCode).toMatch(/^SJ-\d{6}$/);
    expect(userB.user.poetryCode).toMatch(/^SJ-\d{6}$/);
    expect(userA.user.poetryCode).not.toBe(userB.user.poetryCode);

    await expect(
      registerShijingUser({
        username: 'another_user',
        password: 'passwordC3',
        displayName: '  林清歌 ',
      }),
    ).rejects.toThrow(ShijingAuthError);

    // Rejects modifying poetryCode via PATCH /api/auth/me
    const tamperRes = await patchMe({ poetryCode: 'SJ-999999' });
    expect(tamperRes.status).toBe(400);
  });

  it('enforces nickname uniqueness on profile edit while allowing rich optional fields', async () => {
    // Colliding with userB's nickname returns 409
    const dupRes = await patchMe({ displayName: '沈墨言' }, userA);
    expect(dupRes.status).toBe(409);

    // Updating full rich profile succeeds and preserves immutable poetryCode
    const presetAvatar = PRESET_AVATARS[3]!.src;
    const birthday = '2001-05-12';
    expect(inferZodiacFromBirthday(birthday)).toBe('金牛座');

    const okRes = await patchMe(
      {
        displayName: '青衫林客',
        avatar: presetAvatar,
        signature: '一蓑烟雨任平生，半卷唐诗慰长夜。',
        gender: '女',
        birthday,
        zodiac: '金牛座',
        mbti: 'infj',
        region: '杭州',
      },
      userA,
    );
    expect(okRes.status).toBe(200);
    const payload = await okRes.json();
    expect(payload.user).toMatchObject({
      id: userA.user.id,
      displayName: '青衫林客',
      poetryCode: userA.user.poetryCode,
      avatar: presetAvatar,
      signature: '一蓑烟雨任平生，半卷唐诗慰长夜。',
      gender: '女',
      birthday: '2001-05-12',
      zodiac: '金牛座',
      mbti: 'INFJ',
      region: '杭州',
    });

    // Rejects invalid MBTI, invalid zodiac, invalid birthday, or arbitrary external avatar URL
    expect((await patchMe({ mbti: 'XXXX' })).status).toBe(400);
    expect((await patchMe({ zodiac: '不存在座' })).status).toBe(400);
    expect((await patchMe({ birthday: '2020-02-31' })).status).toBe(400);
    expect((await patchMe({ avatar: 'https://evil.example/a.png' })).status).toBe(400);
  });

  it('uploads, re-encodes to WebP, and serves custom avatars safely', async () => {
    const pngBuffer = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 32, g: 63, b: 57, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const form = new FormData();
    form.append('file', new File([new Uint8Array(pngBuffer)], 'me.png', { type: 'image/png' }));

    state.ownerId = ownerIdForUser(userA.user.id);
    const uploadRes = await uploadAvatar(
      new Request('http://localhost/api/auth/avatar', {
        method: 'POST',
        headers: { cookie: cookieOf(userA.setCookie) },
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(200);
    const uploaded = await uploadRes.json();
    expect(uploaded.avatarUrl).toMatch(new RegExp(`^/api/auth/avatar/${userA.user.id}\\?v=\\d+$`));
    expect(uploaded.user.avatar).toBe(uploaded.avatarUrl);

    // Fetch uploaded avatar bytes
    const fetchRes = await getAvatar(
      new Request(`http://localhost${uploaded.avatarUrl}`),
      { params: Promise.resolve({ userId: userA.user.id }) },
    );
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.headers.get('content-type')).toBe('image/webp');
    expect(fetchRes.headers.get('x-content-type-options')).toBe('nosniff');
    const servedBytes = Buffer.from(await fetchRes.arrayBuffer());
    const meta = await sharp(servedBytes).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(256);
    expect(meta.height).toBe(256);

    // Non-image spoofed payload fails cleanly with 400
    const badForm = new FormData();
    badForm.append('file', new File(['not an image'], 'fake.png', { type: 'image/png' }));
    const badRes = await uploadAvatar(
      new Request('http://localhost/api/auth/avatar', {
        method: 'POST',
        headers: { cookie: cookieOf(userA.setCookie) },
        body: badForm,
      }),
    );
    expect(badRes.status).toBe(400);
  });
});

describe('two-user social chat, poetry-code search, and audio/video call signaling', () => {
  it('supports poetry-code search, friend invite/accept, group + DM messaging, and audio/video WebRTC signaling', async () => {
    const tx = state.db as never;

    // 1. User B finds User A by full poetryCode AND by bare 6-digit code
    const byCode = await findChatPeople(tx, userB.user.id, userA.user.poetryCode);
    expect(byCode).toHaveLength(1);
    expect(byCode[0]).toMatchObject({
      id: userA.user.id,
      displayName: '青衫林客',
      poetryCode: userA.user.poetryCode,
      mbti: 'INFJ',
      zodiac: '金牛座',
      region: '杭州',
      signature: '一蓑烟雨任平生，半卷唐诗慰长夜。',
    });

    const bareDigits = userA.user.poetryCode.replace(/^SJ-/, '');
    const byDigits = await findChatPeople(tx, userB.user.id, bareDigits);
    expect(byDigits[0]?.id).toBe(userA.user.id);

    // 2. Strangers cannot DM or call before becoming friends
    await expect(
      writeSocial(tx, userB.user.id, {
        action: 'message',
        target: userA.user.id,
        text: '你好',
      }),
    ).rejects.toThrow('请先成为好友');

    await expect(
      writeSocial(tx, userB.user.id, {
        action: 'call',
        target: userA.user.id,
        mode: 'audio',
        offer: { type: 'offer', sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n' },
      }),
    ).rejects.toThrow('请先成为好友');

    // 3. Friend invite -> accept
    await writeSocial(tx, userB.user.id, { action: 'invite', target: userA.user.id });
    const snapAIncoming = await socialSnapshot(tx, userA.user.id, null);
    expect(snapAIncoming.contacts[0]).toMatchObject({ id: userB.user.id, state: 'incoming' });

    await writeSocial(tx, userA.user.id, { action: 'accept', target: userB.user.id });
    const snapBAccepted = await socialSnapshot(tx, userB.user.id, null);
    expect(snapBAccepted.contacts[0]).toMatchObject({
      id: userA.user.id,
      state: 'accepted',
      poetryCode: userA.user.poetryCode,
      mbti: 'INFJ',
      region: '杭州',
    });

    // 4. Group & DM messaging (including idempotent clientId retry)
    const nonce = '11111111-2222-4333-8444-555555555555';
    const msg1 = await writeSocial(tx, userA.user.id, {
      action: 'message',
      target: null,
      text: '春江潮水连海平，海上明月共潮生。',
      clientId: nonce,
    });
    const msg1Dup = await writeSocial(tx, userA.user.id, {
      action: 'message',
      target: null,
      text: '春江潮水连海平，海上明月共潮生。',
      clientId: nonce,
    });
    expect(msg1Dup.id).toBe(msg1.id);

    await writeSocial(tx, userB.user.id, {
      action: 'message',
      target: userA.user.id,
      text: '林兄好，今晚一起品《春江花月夜》如何？',
    });
    const dmSnapA = await socialSnapshot(tx, userA.user.id, userB.user.id);
    expect(dmSnapA.messages).toHaveLength(1);
    expect(dmSnapA.messages[0]?.text).toBe('林兄好，今晚一起品《春江花月夜》如何？');
    expect(dmSnapA.messages[0]?.author.poetryCode).toBe(userB.user.poetryCode);

    // 5. Audio call signaling lifecycle: offer -> busy guard -> answer -> end
    const offerSdp = 'v=0\r\no=- 100 2 IN IP4 127.0.0.1\r\ns=audio-call\r\n';
    const answerSdp = 'v=0\r\no=- 200 2 IN IP4 127.0.0.1\r\ns=audio-answer\r\n';
    const audioCall = await writeSocial(tx, userA.user.id, {
      action: 'call',
      target: userB.user.id,
      mode: 'audio',
      offer: { type: 'offer', sdp: offerSdp },
    });
    expect(audioCall.id).toBeTruthy();

    const snapBRinging = await socialSnapshot(tx, userB.user.id, userA.user.id);
    expect(snapBRinging.call).toMatchObject({
      id: audioCall.id,
      mode: 'audio',
      status: 'ringing',
      mine: false,
      offer: { type: 'offer', sdp: offerSdp },
    });

    // Duplicate concurrent call is blocked
    await expect(
      writeSocial(tx, userB.user.id, {
        action: 'call',
        target: userA.user.id,
        mode: 'video',
        offer: { type: 'offer', sdp: offerSdp },
      }),
    ).rejects.toThrow('已有通话正在进行');

    await writeSocial(tx, userB.user.id, {
      action: 'answer',
      callId: audioCall.id!,
      answer: { type: 'answer', sdp: answerSdp },
    });
    const snapAAccepted = await socialSnapshot(tx, userA.user.id, userB.user.id);
    expect(snapAAccepted.call).toMatchObject({
      id: audioCall.id,
      mode: 'audio',
      status: 'accepted',
      mine: true,
      answer: { type: 'answer', sdp: answerSdp },
    });

    await writeSocial(tx, userA.user.id, { action: 'end', callId: audioCall.id! });
    const snapAEnded = await socialSnapshot(tx, userA.user.id, userB.user.id);
    expect(snapAEnded.call).toBeNull();

    // 6. Video call signaling lifecycle
    const videoCall = await writeSocial(tx, userB.user.id, {
      action: 'call',
      target: userA.user.id,
      mode: 'video',
      offer: { type: 'offer', sdp: 'v=0\r\ns=video-call\r\n' },
    });
    const snapAVideo = await socialSnapshot(tx, userA.user.id, userB.user.id);
    expect(snapAVideo.call).toMatchObject({
      id: videoCall.id,
      mode: 'video',
      status: 'ringing',
      mine: false,
    });
    await writeSocial(tx, userA.user.id, {
      action: 'answer',
      callId: videoCall.id!,
      answer: { type: 'answer', sdp: 'v=0\r\ns=video-answer\r\n' },
    });
    await writeSocial(tx, userB.user.id, { action: 'end', callId: videoCall.id! });
    expect((await socialSnapshot(tx, userB.user.id, userA.user.id)).call).toBeNull();
  });

  it('supports WeChat-grade nickname check, remarks, pins, unread counts, 2-min recall, media isolation, and cancel/remove', async () => {
    const tx = state.db as never;
    const userC = await registerShijingUser({
      username: 'outsider_c',
      password: 'passwordC3',
      displayName: '路人丙',
    });

    // 1. Live nickname availability endpoint
    const takenRes = await getMe(
      new Request(`http://localhost/api/auth/me?checkNickname=${encodeURIComponent('沈墨言')}`, {
        headers: { cookie: cookieOf(userA.setCookie) },
      }),
    );
    expect((await takenRes.json()).available).toBe(false);
    const selfRes = await getMe(
      new Request(`http://localhost/api/auth/me?checkNickname=${encodeURIComponent('青衫林客')}`, {
        headers: { cookie: cookieOf(userA.setCookie) },
      }),
    );
    expect((await selfRes.json()).available).toBe(true);
    expect(composeBirthdayString('1999', '5', '12')).toBe('1999-05-12');
    expect(parseRegionSelection('浙江 · 杭州')).toEqual({ province: '浙江', city: '杭州' });
    expect(formatRegionPair('浙江', '杭州')).toBe('浙江 · 杭州');

    // 2. Owner-scoped friend remark + pin + read receipt unreadCount
    await writeSocial(tx, userA.user.id, { action: 'remark', target: userB.user.id, remark: '杭州老友' });
    await writeSocial(tx, userA.user.id, { action: 'pin', target: userB.user.id, pinned: true });
    const dmSent = await writeSocial(tx, userB.user.id, {
      action: 'message',
      target: userA.user.id,
      text: '试一下未读角标与撤回',
    });
    const snapAUnread = await socialSnapshot(tx, userA.user.id, userB.user.id);
    const contactBFromA = snapAUnread.contacts.find((c) => c.id === userB.user.id)!;
    expect(contactBFromA.remark).toBe('杭州老友');
    expect(contactBFromA.pinned).toBe(true);
    expect(contactBFromA.unreadCount).toBeGreaterThanOrEqual(1);
    // User B does NOT see User A's private remark
    const snapBPrivate = await socialSnapshot(tx, userB.user.id, userA.user.id);
    expect(snapBPrivate.contacts.find((c) => c.id === userA.user.id)?.remark).toBe('');

    // Mark read clears unreadCount
    await writeSocial(tx, userA.user.id, { action: 'read', target: userB.user.id, lastId: dmSent.id! });
    const snapARead = await socialSnapshot(tx, userA.user.id, userB.user.id);
    expect(snapARead.contacts.find((c) => c.id === userB.user.id)?.unreadCount).toBe(0);

    // 3. Recall within 2 minutes hides body and marks recalled=true; other user cannot recall
    await expect(
      writeSocial(tx, userA.user.id, { action: 'recall', messageId: dmSent.id! }),
    ).rejects.toThrow('未找到可撤回的消息');
    await writeSocial(tx, userB.user.id, { action: 'recall', messageId: dmSent.id! });
    const snapAfterRecall = await socialSnapshot(tx, userA.user.id, userB.user.id);
    const recalledMsg = snapAfterRecall.messages.find((m) => m.id === dmSent.id)!;
    expect(recalledMsg.recalled).toBe(true);
    expect(recalledMsg.text).toBe('');

    // 4. Social media (image & voice) access isolation: DM media accessible to A & B, forbidden to outsider C
    const dmImg = await saveSocialMedia(tx, {
      senderId: userA.user.id,
      targetId: userB.user.id,
      kind: 'image',
      mimeType: 'image/webp',
      bytes: Buffer.from('fake-webp-bytes'),
      width: 320,
      height: 240,
    });
    expect(await readSocialMedia(tx, userB.user.id, dmImg.id)).not.toBeNull();
    await expect(readSocialMedia(tx, userC.user.id, dmImg.id)).rejects.toThrow('无权访问');

    // Token format helpers round-trip cleanly
    const imgTok = buildImageToken(dmImg.url, 320, 240);
    expect(parseImageToken(imgTok)).toEqual({ url: dmImg.url, width: 320, height: 240 });
    expect(summarizeSocialMessage(imgTok)).toBe('[图片]');
    const voiceTok = buildVoiceToken(dmImg.url, 7);
    expect(parseVoiceToken(voiceTok)).toEqual({ url: dmImg.url, durationSec: 7 });
    expect(summarizeSocialMessage(voiceTok)).toBe('[语音 7"]');
    const quoteTok = buildQuoteMessage('杭州老友', '原句摘录', '收到！');
    expect(parseQuoteMessage(quoteTok)).toEqual({ author: '杭州老友', snippet: '原句摘录', body: '收到！' });
    const poemTok = buildPoemCardMessage({
      title: '枫桥夜泊',
      author: '唐 · 张继',
      excerpt: '月落乌啼霜满天',
      href: '/poems/cp-111111111111111111111111',
    });
    expect(parsePoemCardMessage(poemTok)?.title).toBe('枫桥夜泊');

    // 5. Cancel outgoing invite & remove accepted friend
    await writeSocial(tx, userA.user.id, { action: 'invite', target: userC.user.id });
    await writeSocial(tx, userA.user.id, { action: 'cancel', target: userC.user.id });
    expect((await socialSnapshot(tx, userC.user.id, null)).contacts).toHaveLength(0);

    await writeSocial(tx, userA.user.id, { action: 'remove', target: userB.user.id });
    expect((await socialSnapshot(tx, userA.user.id, null)).contacts).toHaveLength(0);
    expect((await socialSnapshot(tx, userB.user.id, null)).contacts).toHaveLength(0);
  });
});
