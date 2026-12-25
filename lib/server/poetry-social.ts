import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type {
  ChatCall,
  ChatContact,
  ChatMessage,
  ChatModeration,
  ChatPerson,
  ChatReport,
  SocialSnapshot,
} from '@/lib/poetry/social-types';
import { deriveFallbackPoetryCode } from '@/lib/poetry/user-profile';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import { authDatabase, ensureAuthSchema, type Queryable } from './shijing-auth';
import { AccountRequestError } from './shijing-account-route';

const actorId = z.string().regex(/^[\w-]{1,64}$/);
const messageId = z.string().regex(/^[1-9]\d{0,17}$/);
const description = z.object({
  type: z.enum(['offer', 'answer']),
  sdp: z.string().min(1).max(64000),
});
const mode = z.enum(['audio', 'video']);

export const socialAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('invite'), target: actorId }),
  z.object({ action: z.literal('accept'), target: actorId }),
  z.object({ action: z.literal('decline'), target: actorId }),
  z.object({ action: z.literal('cancel'), target: actorId }),
  z.object({ action: z.literal('remove'), target: actorId }),
  z.object({ action: z.literal('remark'), target: actorId, remark: z.string().trim().max(32) }),
  z.object({ action: z.literal('pin'), target: actorId, pinned: z.boolean() }),
  z.object({
    action: z.literal('read'),
    target: actorId.nullable(),
    lastId: messageId,
  }),
  z.object({
    action: z.literal('message'),
    target: actorId.nullable(),
    text: z.string().trim().min(1).max(1000),
    clientId: z.uuid().optional(),
    senderId: actorId.optional(),
  }),
  z.object({ action: z.literal('recall'), messageId }),
  z.object({ action: z.literal('report'), messageId, reason: z.string().trim().min(1).max(300) }),
  z.object({
    action: z.literal('call'),
    target: actorId,
    mode,
    offer: description.refine((value) => value.type === 'offer'),
  }),
  z.object({
    action: z.literal('answer'),
    callId: z.uuid(),
    answer: description.refine((value) => value.type === 'answer'),
  }),
  z.object({ action: z.literal('end'), callId: z.uuid() }),
]);
export type SocialAction = z.infer<typeof socialAction>;
export const moderationAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('hide'), messageId, reportId: z.uuid().optional() }),
  z.object({ action: z.literal('dismiss'), reportId: z.uuid() }),
  z.object({ action: z.literal('mute'), target: actorId }),
  z.object({ action: z.literal('unmute'), target: actorId }),
]);

const schemaKey = Symbol.for('shijing.social.schema.v4');
const liveKey = Symbol.for('shijing.social.live.v1');
type Invalidate = (audience: string[] | null) => void;
type LiveState = { subscribers: Set<Invalidate>; connection?: Promise<void> };
const globals = globalThis as typeof globalThis & {
  [schemaKey]?: Promise<void>;
  [liveKey]?: LiveState;
};
const live = (globals[liveKey] ??= { subscribers: new Set() });

export async function ensureSocialSchema() {
  if (globals[schemaKey]) return globals[schemaKey];
  globals[schemaKey] = (async () => {
    await ensureAuthSchema();
    const db = await authDatabase();
    await db.query(`
      CREATE TABLE IF NOT EXISTS poetry_social_contacts (
        left_id text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        right_id text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        requested_by text NOT NULL,
        state text NOT NULL CHECK (state IN ('pending','accepted')),
        PRIMARY KEY(left_id,right_id),
        CHECK(left_id < right_id AND requested_by IN (left_id,right_id))
      );
      CREATE INDEX IF NOT EXISTS poetry_social_contacts_right ON poetry_social_contacts(right_id);
      CREATE TABLE IF NOT EXISTS poetry_social_messages (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        sender text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        recipient text REFERENCES shijing_users(id) ON DELETE CASCADE,
        body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
        created_at timestamptz NOT NULL DEFAULT now(),
        hidden_at timestamptz,
        hidden_by text REFERENCES shijing_users(id) ON DELETE SET NULL,
        CHECK(recipient IS NULL OR recipient <> sender)
      );
      ALTER TABLE poetry_social_messages ADD COLUMN IF NOT EXISTS client_nonce uuid;
      ALTER TABLE poetry_social_messages ADD COLUMN IF NOT EXISTS recalled_at timestamptz;
      CREATE UNIQUE INDEX IF NOT EXISTS poetry_social_nonce_per_sender
        ON poetry_social_messages(sender, client_nonce) WHERE client_nonce IS NOT NULL;
      CREATE INDEX IF NOT EXISTS poetry_social_public_recent ON poetry_social_messages (id DESC)
        WHERE recipient IS NULL AND hidden_at IS NULL;
      CREATE INDEX IF NOT EXISTS poetry_social_private_recent ON poetry_social_messages (sender, recipient, id DESC)
        WHERE recipient IS NOT NULL AND hidden_at IS NULL;
      CREATE TABLE IF NOT EXISTS poetry_social_remarks (
        owner_id   text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        target_id  text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        remark     text NOT NULL DEFAULT '',
        pinned     boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (owner_id, target_id)
      );
      CREATE TABLE IF NOT EXISTS poetry_social_reads (
        user_id      text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        room_key     text NOT NULL,
        last_read_id bigint NOT NULL DEFAULT 0,
        updated_at   timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, room_key)
      );
      CREATE TABLE IF NOT EXISTS poetry_social_media (
        id          text PRIMARY KEY,
        sender_id   text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        target_id   text REFERENCES shijing_users(id) ON DELETE CASCADE,
        kind        text NOT NULL CHECK (kind IN ('image', 'voice')),
        mime_type   text NOT NULL,
        bytes       bytea NOT NULL,
        duration_ms int NOT NULL DEFAULT 0,
        width       int NOT NULL DEFAULT 0,
        height      int NOT NULL DEFAULT 0,
        created_at  timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS poetry_social_media_sender ON poetry_social_media(sender_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS poetry_social_reports (
        id uuid PRIMARY KEY,
        message_id bigint NOT NULL REFERENCES poetry_social_messages(id) ON DELETE CASCADE,
        reporter text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        reason text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        resolved_by text REFERENCES shijing_users(id) ON DELETE SET NULL,
        UNIQUE(message_id, reporter)
      );
      CREATE INDEX IF NOT EXISTS poetry_social_unresolved_reports ON poetry_social_reports(created_at DESC) WHERE resolved_at IS NULL;
      CREATE TABLE IF NOT EXISTS poetry_social_mutes (
        user_id text PRIMARY KEY REFERENCES shijing_users(id) ON DELETE CASCADE,
        muted_until timestamptz NOT NULL
      );
      CREATE TABLE IF NOT EXISTS poetry_social_calls (
        id uuid PRIMARY KEY,
        caller text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        callee text NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        mode text NOT NULL CHECK (mode IN ('audio','video')),
        state text NOT NULL CHECK (state IN ('ringing','accepted','ended')),
        offer jsonb,
        answer jsonb,
        expires_at timestamptz NOT NULL,
        CHECK(caller <> callee)
      );
      CREATE INDEX IF NOT EXISTS poetry_social_active_caller ON poetry_social_calls(caller,expires_at) WHERE state <> 'ended';
      CREATE INDEX IF NOT EXISTS poetry_social_active_callee ON poetry_social_calls(callee,expires_at) WHERE state <> 'ended';
    `);
  })().catch((error) => {
    globals[schemaKey] = undefined;
    throw error;
  });
  return globals[schemaKey];
}

export function subscribeSocialChanges(callback: Invalidate) {
  live.subscribers.add(callback);
  return () => live.subscribers.delete(callback);
}

export async function startSocialNotifications() {
  if (live.connection) return live.connection;
  live.connection = (async () => {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    const client = await pool.connect();
    client.on('notification', ({ payload }) => {
      if (!payload) return;
      try {
        const audience: string[] | null = JSON.parse(payload);
        for (const subscriber of live.subscribers) subscriber(audience);
      } catch {
        // Ignore invalid notification payloads.
      }
    });
    client.once('error', () => {
      live.connection = undefined;
      client.release(true);
    });
    try {
      await client.query('LISTEN shijing_social');
    } catch (error) {
      client.release(true);
      throw error;
    }
  })().catch((error) => {
    live.connection = undefined;
    throw error;
  });
  return live.connection;
}

function wake(tx: Queryable, audience: string[] | null) {
  return tx.query("SELECT pg_notify('shijing_social', $1)", [JSON.stringify(audience)]);
}

const person = (alias: string) =>
  `jsonb_build_object(
    'id', ${alias}.id,
    'username', ${alias}.username,
    'displayName', ${alias}.display_name,
    'poetryCode', COALESCE(NULLIF(btrim(${alias}.poetry_code), ''), ''),
    'avatar', ${alias}.avatar,
    'signature', COALESCE(${alias}.signature, ''),
    'gender', COALESCE(${alias}.gender, ''),
    'birthday', COALESCE(${alias}.birthday, ''),
    'zodiac', COALESCE(${alias}.zodiac, ''),
    'mbti', COALESCE(${alias}.mbti, ''),
    'region', COALESCE(${alias}.region, '')
  )`;
const messageFields = `m.id::text, ${person('u')} AS author, CASE WHEN m.recalled_at IS NOT NULL THEN '' ELSE m.body END AS text, (m.recalled_at IS NOT NULL) AS recalled, m.created_at AS "createdAt"`;
const messageFrom = 'FROM poetry_social_messages m JOIN shijing_users u ON u.id=m.sender';

function hydratePerson<T extends ChatPerson>(raw: T): T {
  return {
    ...raw,
    poetryCode: raw.poetryCode?.trim() || deriveFallbackPoetryCode(raw.id),
    avatar: normalizeLearnerAvatar(raw.avatar),
    signature: raw.signature ?? '',
    gender: raw.gender ?? '',
    birthday: raw.birthday ?? '',
    zodiac: raw.zodiac ?? '',
    mbti: raw.mbti ?? '',
    region: raw.region ?? '',
  };
}

function hydrateMessage(raw: ChatMessage): ChatMessage {
  return {
    ...raw,
    author: hydratePerson(raw.author),
  };
}

async function readMute(tx: Queryable, me: string) {
  const { rows } = await tx.query<{ until: string }>(
    'SELECT muted_until::text AS until FROM poetry_social_mutes WHERE user_id=$1 AND muted_until>now()',
    [me],
  );
  return rows[0]?.until ?? null;
}

export async function requireContact(tx: Queryable, me: string, target: string) {
  const result = await tx.query(
    `SELECT 1 FROM poetry_social_contacts c JOIN shijing_users u ON u.id=$2 AND u.status='active'
     WHERE left_id=least($1,$2) AND right_id=greatest($1,$2) AND state='accepted'`,
    [me, target],
  );
  if (!result.rows.length) throw new AccountRequestError(403, '请先成为好友。');
}

export async function isSocialMuted(tx: Queryable, me: string): Promise<boolean> {
  return Boolean(await readMute(tx, me));
}

export async function saveSocialMedia(
  tx: Queryable,
  input: {
    senderId: string;
    targetId: string | null;
    kind: 'image' | 'voice';
    mimeType: string;
    bytes: Buffer;
    durationMs?: number;
    width?: number;
    height?: number;
  },
): Promise<{ id: string; url: string; width: number; height: number; durationMs: number }> {
  if (await readMute(tx, input.senderId)) {
    throw new AccountRequestError(403, '禁言期间无法发送图片或语音消息。');
  }
  if (input.targetId) {
    if (input.targetId === input.senderId) {
      throw new AccountRequestError(400, '请选择另一位诗友。');
    }
    await requireContact(tx, input.senderId, input.targetId);
  }
  const id = randomUUID().replace(/-/g, '');
  const width = Math.max(0, Math.round(input.width ?? 0));
  const height = Math.max(0, Math.round(input.height ?? 0));
  const durationMs = Math.max(0, Math.round(input.durationMs ?? 0));
  await tx.query(
    `INSERT INTO poetry_social_media (id, sender_id, target_id, kind, mime_type, bytes, duration_ms, width, height)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      input.senderId,
      input.targetId,
      input.kind,
      input.mimeType,
      input.bytes,
      durationMs,
      width,
      height,
    ],
  );
  return {
    id,
    url: `/api/poetry/social/media/${id}`,
    width,
    height,
    durationMs,
  };
}

export async function readSocialMedia(
  tx: Queryable,
  viewerId: string,
  mediaId: string,
): Promise<{ bytes: Buffer; mimeType: string; kind: 'image' | 'voice' } | null> {
  const { rows } = await tx.query<{
    sender_id: string;
    target_id: string | null;
    kind: 'image' | 'voice';
    mime_type: string;
    bytes: Uint8Array | Buffer;
  }>(
    `SELECT sender_id, target_id, kind, mime_type, bytes
       FROM poetry_social_media
      WHERE id = $1
      LIMIT 1`,
    [mediaId],
  );
  const row = rows[0];
  if (!row) return null;
  if (row.target_id !== null && row.sender_id !== viewerId && row.target_id !== viewerId) {
    throw new AccountRequestError(403, '无权访问该私聊媒体文件。');
  }
  return {
    bytes: Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes),
    mimeType: row.mime_type,
    kind: row.kind,
  };
}

export async function findChatPeople(tx: Queryable, me: string, q: string) {
  const trimmed = q.trim();
  if (trimmed.length < 2) return [];
  const normalizedCode = trimmed.toUpperCase();
  const prefixedCode = /^\d{4,10}$/.test(normalizedCode) ? `SJ-${normalizedCode}` : normalizedCode;
  const { rows } = await tx.query<ChatPerson & Record<string, unknown>>(
    `SELECT id, username, display_name AS "displayName",
            COALESCE(NULLIF(btrim(poetry_code), ''), '') AS "poetryCode",
            avatar,
            COALESCE(signature, '') AS signature,
            COALESCE(gender, '') AS gender,
            COALESCE(birthday, '') AS birthday,
            COALESCE(zodiac, '') AS zodiac,
            COALESCE(mbti, '') AS mbti,
            COALESCE(region, '') AS region
       FROM shijing_users
      WHERE id <> $1
        AND status = 'active'
        AND (
          position(lower($2) in lower(username)) > 0
          OR position(lower($2) in lower(display_name)) > 0
          OR position(lower($2) in lower(COALESCE(poetry_code, ''))) > 0
          OR upper(COALESCE(poetry_code, '')) = $3
        )
      ORDER BY (upper(COALESCE(poetry_code, '')) = $3) DESC,
               (lower(btrim(display_name)) = lower($2)) DESC,
               (lower(username) = lower($2)) DESC,
               username
      LIMIT 8`,
    [me, trimmed, prefixedCode],
  );
  return rows.map((row) => hydratePerson(row));
}

export async function socialSnapshot(
  tx: Queryable,
  me: string,
  target: string | null,
  limit = 100,
): Promise<SocialSnapshot> {
  if (target) await requireContact(tx, me, target);
  const contacts = await tx.query<ChatContact & Record<string, unknown>>(
    `SELECT u.id, u.username, u.display_name AS "displayName",
       COALESCE(NULLIF(btrim(u.poetry_code), ''), '') AS "poetryCode",
       u.avatar,
       COALESCE(u.signature, '') AS signature,
       COALESCE(u.gender, '') AS gender,
       COALESCE(u.birthday, '') AS birthday,
       COALESCE(u.zodiac, '') AS zodiac,
       COALESCE(u.mbti, '') AS mbti,
       COALESCE(u.region, '') AS region,
       COALESCE(rm.remark, '') AS remark,
       COALESCE(rm.pinned, false) AS pinned,
       CASE WHEN recent.recalled_at IS NOT NULL THEN '[撤回了一条消息]' ELSE recent.body END AS preview,
       recent.created_at AS activity, recent.sender AS "lastSender", recent.id::text AS "lastId",
       COALESCE(unread.cnt, 0)::int AS "unreadCount",
       CASE WHEN c.state='accepted' THEN 'accepted' WHEN c.requested_by=$1 THEN 'outgoing' ELSE 'incoming' END AS state
     FROM poetry_social_contacts c
     JOIN shijing_users u ON u.id=CASE WHEN c.left_id=$1 THEN c.right_id ELSE c.left_id END
     LEFT JOIN poetry_social_remarks rm ON rm.owner_id=$1 AND rm.target_id=u.id
     LEFT JOIN poetry_social_reads rd ON rd.user_id=$1 AND rd.room_key=u.id
     LEFT JOIN LATERAL (
       SELECT id, body, recalled_at, created_at, sender FROM poetry_social_messages
       WHERE c.state='accepted' AND hidden_at IS NULL AND
         ((sender=$1 AND recipient=u.id) OR (sender=u.id AND recipient=$1))
       ORDER BY id DESC LIMIT 1
     ) recent ON TRUE
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::int AS cnt FROM poetry_social_messages
       WHERE c.state='accepted' AND hidden_at IS NULL AND recalled_at IS NULL
         AND sender=u.id AND recipient=$1
         AND id > COALESCE(rd.last_read_id, 0)
     ) unread ON TRUE
     WHERE (c.left_id=$1 OR c.right_id=$1) AND u.status='active'
     ORDER BY COALESCE(rm.pinned, false) DESC, recent.id DESC NULLS LAST, u.username`,
    [me],
  );
  const groupUnreadRes = await tx.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
       FROM poetry_social_messages m
       LEFT JOIN poetry_social_reads rd ON rd.user_id=$1 AND rd.room_key=':group'
      WHERE m.recipient IS NULL
        AND m.hidden_at IS NULL
        AND m.recalled_at IS NULL
        AND m.sender <> $1
        AND m.id > COALESCE(rd.last_read_id, 0)`,
    [me],
  );
  const messages = await tx.query<ChatMessage & Record<string, unknown>>(
    `SELECT ${messageFields} ${messageFrom}
     WHERE m.hidden_at IS NULL AND (
       ($2::text IS NULL AND m.recipient IS NULL) OR
       (m.sender=$1 AND m.recipient=$2) OR (m.sender=$2 AND m.recipient=$1)
     ) ORDER BY m.id DESC LIMIT $3`,
    [me, target, limit + 1],
  );
  const calls = await tx.query<ChatCall & Record<string, unknown>>(
    `SELECT c.id,c.mode,c.state AS status,(c.caller=$1) AS mine,${person('u')} AS person,
       CASE WHEN c.callee=$1 THEN c.offer END AS offer,
       CASE WHEN c.caller=$1 THEN c.answer END AS answer
     FROM poetry_social_calls c JOIN shijing_users u ON u.id=CASE WHEN c.caller=$1 THEN c.callee ELSE c.caller END
     WHERE (c.caller=$1 OR c.callee=$1) AND c.expires_at>now() AND c.state<>'ended'
     ORDER BY c.expires_at DESC LIMIT 1`,
    [me],
  );
  const groupLatest = target
    ? (
        await tx.query<ChatMessage & Record<string, unknown>>(
          `SELECT ${messageFields} ${messageFrom} WHERE m.recipient IS NULL AND m.hidden_at IS NULL ORDER BY m.id DESC LIMIT 1`,
        )
      ).rows[0]
    : messages.rows[0];
  const activeCall = calls.rows[0]
    ? { ...calls.rows[0], person: hydratePerson(calls.rows[0].person) }
    : null;
  return {
    contacts: contacts.rows.map((row) => hydratePerson(row)),
    messages: messages.rows.slice(0, limit).reverse().map((row) => hydrateMessage(row)),
    hasMore: messages.rows.length > limit,
    groupLatest: groupLatest ? hydrateMessage(groupLatest) : null,
    groupUnreadCount: Number(groupUnreadRes.rows[0]?.cnt ?? 0),
    viewerId: me,
    call: activeCall,
    mutedUntil: await readMute(tx, me),
  };
}

export function isChatId(value: string) {
  return actorId.safeParse(value).success;
}

export async function writeSocial(tx: Queryable, me: string, action: SocialAction) {
  const target = 'target' in action ? action.target : null;
  if (target === me) throw new AccountRequestError(400, '请选择另一位用户。');
  if (['invite', 'call', 'message'].includes(action.action) && (await readMute(tx, me))) {
    throw new AccountRequestError(403, '禁言期间无法发送消息、添加好友或发起通话。');
  }

  switch (action.action) {
    case 'invite': {
      const { rows } = await tx.query(
        "SELECT 1 FROM shijing_users WHERE id=$1 AND status='active'",
        [action.target],
      );
      if (!rows.length) throw new AccountRequestError(404, '该用户暂不可添加。');
      await tx.query(
        `INSERT INTO poetry_social_contacts (left_id,right_id,requested_by,state)
         VALUES(least($1,$2),greatest($1,$2),$1,'pending') ON CONFLICT DO NOTHING`,
        [me, action.target],
      );
      await wake(tx, [me, action.target]);
      return {};
    }
    case 'accept':
    case 'decline': {
      const accept = action.action === 'accept';
      const change = accept
        ? "UPDATE poetry_social_contacts SET state='accepted'"
        : 'DELETE FROM poetry_social_contacts';
      const { rows } = await tx.query(
        `${change} WHERE left_id=least($1,$2) AND right_id=greatest($1,$2) AND requested_by=$2 AND state='pending' RETURNING left_id`,
        [me, action.target],
      );
      if (!rows.length) throw new AccountRequestError(409, '该好友申请已处理或不存在。');
      await wake(tx, [me, action.target]);
      return {};
    }
    case 'cancel': {
      const { rows } = await tx.query(
        `DELETE FROM poetry_social_contacts
          WHERE left_id=least($1,$2) AND right_id=greatest($1,$2)
            AND requested_by=$1 AND state='pending'
          RETURNING left_id`,
        [me, action.target],
      );
      if (!rows.length) throw new AccountRequestError(409, '该好友申请已处理或不存在。');
      await wake(tx, [me, action.target]);
      return {};
    }
    case 'remove': {
      const { rows } = await tx.query(
        `DELETE FROM poetry_social_contacts
          WHERE left_id=least($1,$2) AND right_id=greatest($1,$2) AND state='accepted'
          RETURNING left_id`,
        [me, action.target],
      );
      if (!rows.length) throw new AccountRequestError(404, '对方当前不是你的好友。');
      await tx.query(
        `UPDATE poetry_social_calls SET state='ended',offer=NULL,answer=NULL
          WHERE state<>'ended' AND ((caller=$1 AND callee=$2) OR (caller=$2 AND callee=$1))`,
        [me, action.target],
      );
      await tx.query(
        `DELETE FROM poetry_social_remarks
          WHERE (owner_id=$1 AND target_id=$2) OR (owner_id=$2 AND target_id=$1)`,
        [me, action.target],
      );
      await wake(tx, [me, action.target]);
      return {};
    }
    case 'remark': {
      await requireContact(tx, me, action.target);
      await tx.query(
        `INSERT INTO poetry_social_remarks (owner_id, target_id, remark, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (owner_id, target_id) DO UPDATE
           SET remark = EXCLUDED.remark, updated_at = now()`,
        [me, action.target, action.remark],
      );
      await wake(tx, [me]);
      return {};
    }
    case 'pin': {
      await requireContact(tx, me, action.target);
      await tx.query(
        `INSERT INTO poetry_social_remarks (owner_id, target_id, pinned, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (owner_id, target_id) DO UPDATE
           SET pinned = EXCLUDED.pinned, updated_at = now()`,
        [me, action.target, action.pinned],
      );
      await wake(tx, [me]);
      return {};
    }
    case 'read': {
      const roomKey = action.target ?? ':group';
      await tx.query(
        `INSERT INTO poetry_social_reads (user_id, room_key, last_read_id, updated_at)
         VALUES ($1, $2, $3::bigint, now())
         ON CONFLICT (user_id, room_key) DO UPDATE
           SET last_read_id = GREATEST(poetry_social_reads.last_read_id, EXCLUDED.last_read_id),
               updated_at = now()`,
        [me, roomKey, action.lastId],
      );
      return {};
    }
    case 'recall': {
      const found = await tx.query<{
        sender: string;
        recipient: string | null;
        recalled_at: string | null;
        within_window: boolean;
      }>(
        `SELECT sender, recipient, recalled_at, (created_at > now() - interval '2 minutes') AS within_window
           FROM poetry_social_messages
          WHERE id = $1 AND hidden_at IS NULL
          LIMIT 1`,
        [action.messageId],
      );
      const row = found.rows[0];
      if (!row || row.sender !== me) {
        throw new AccountRequestError(404, '未找到可撤回的消息。');
      }
      if (row.recalled_at) {
        return { ok: true };
      }
      if (!row.within_window) {
        throw new AccountRequestError(409, '消息发送已超过 2 分钟，无法撤回。');
      }
      await tx.query(
        `UPDATE poetry_social_messages SET recalled_at = now() WHERE id = $1 AND sender = $2`,
        [action.messageId, me],
      );
      await wake(tx, row.recipient ? [me, row.recipient] : null);
      return { ok: true };
    }
    case 'message': {
      if (action.target) await requireContact(tx, me, action.target);
      // Bind a retry to its originating account and message, including after another tab logs in.
      if (action.senderId && action.senderId !== me)
        throw new AccountRequestError(409, '当前账号已更换，请刷新页面。');
      const saved = await tx.query<{ id: string }>(
        `INSERT INTO poetry_social_messages(sender,recipient,body,client_nonce)
         VALUES($1,$2,$3,$4)
         ON CONFLICT (sender,client_nonce) WHERE client_nonce IS NOT NULL DO NOTHING RETURNING id::text`,
        [me, action.target, action.text, action.clientId ?? null],
      );
      if (!saved.rows[0]) {
        const existing = await tx.query<{ id: string }>(
          'SELECT id::text FROM poetry_social_messages WHERE sender=$1 AND client_nonce=$2 AND recipient IS NOT DISTINCT FROM $3::text AND body=$4',
          [me, action.clientId, action.target, action.text],
        );
        if (!existing.rows[0]) throw new AccountRequestError(409, '不是同一条消息，请重新编辑。');
        return { id: existing.rows[0].id };
      }
      await wake(tx, action.target ? [me, action.target] : null);
      return { id: saved.rows[0].id };
    }
    case 'report': {
      const { rows } = await tx.query(
        `INSERT INTO poetry_social_reports(id,message_id,reporter,reason)
         SELECT $1,id,$2,$4 FROM poetry_social_messages WHERE id=$3 AND sender<>$2 AND hidden_at IS NULL
           AND (recipient IS NULL OR recipient=$2)
         ON CONFLICT(message_id,reporter) DO NOTHING RETURNING id`,
        [randomUUID(), me, action.messageId, action.reason],
      );
      if (!rows.length) throw new AccountRequestError(409, '消息不可举报，或已提交过举报。');
      return {};
    }
    case 'call': {
      await requireContact(tx, me, action.target);
      // The request transaction holds both user rows in a fixed order.
      await tx.query(
        `UPDATE poetry_social_calls SET state='ended',offer=NULL,answer=NULL
         WHERE state<>'ended' AND expires_at<=now() AND (caller=ANY($1) OR callee=ANY($1))`,
        [[me, action.target]],
      );
      const active = await tx.query(
        "SELECT 1 FROM poetry_social_calls WHERE state<>'ended' AND (caller=ANY($1) OR callee=ANY($1)) LIMIT 1",
        [[me, action.target]],
      );
      if (active.rows.length) throw new AccountRequestError(409, '你或好友已有通话正在进行。');
      const id = randomUUID();
      await tx.query(
        `INSERT INTO poetry_social_calls(id,caller,callee,mode,state,offer,expires_at)
         VALUES($1,$2,$3,$4,'ringing',$5,now()+interval '60 seconds')`,
        [id, me, action.target, action.mode, action.offer],
      );
      await wake(tx, [me, action.target]);
      return { id };
    }
    case 'answer': {
      const result = await tx.query<{ caller: string }>(
        `UPDATE poetry_social_calls SET state='accepted',answer=$3,expires_at=now()+interval '2 hours'
         WHERE id=$1 AND callee=$2 AND state='ringing' AND expires_at>now() RETURNING caller`,
        [action.callId, me, action.answer],
      );
      if (!result.rows[0]) throw new AccountRequestError(409, '通话邀请已失效。');
      await wake(tx, [me, result.rows[0].caller]);
      return {};
    }
    case 'end': {
      const { rows } = await tx.query<{ caller: string; callee: string }>(
        `UPDATE poetry_social_calls SET state='ended',offer=NULL,answer=NULL
         WHERE id=$1 AND (caller=$2 OR callee=$2) AND state<>'ended' RETURNING caller,callee`,
        [action.callId, me],
      );
      if (rows[0]) await wake(tx, [rows[0].caller, rows[0].callee]);
      return {};
    }
  }
}

export async function readChatModeration(tx: Queryable): Promise<ChatModeration> {
  const open = await tx.query<ChatMessage & Record<string, unknown>>(
    `SELECT ${messageFields} ${messageFrom} WHERE m.recipient IS NULL AND m.hidden_at IS NULL ORDER BY m.id DESC LIMIT 60`,
  );
  const reports = await tx.query<ChatReport & Record<string, unknown>>(
    `SELECT r.id,r.reason,${person('reporter')} AS reporter,(m.recipient IS NOT NULL) AS private,
       jsonb_build_object('id',m.id::text,'author',${person('u')},'text',m.body,'createdAt',m.created_at) AS message
     FROM poetry_social_reports r JOIN poetry_social_messages m ON m.id=r.message_id JOIN shijing_users u ON u.id=m.sender
     JOIN shijing_users reporter ON reporter.id=r.reporter
     WHERE r.resolved_at IS NULL AND m.hidden_at IS NULL ORDER BY r.created_at DESC LIMIT 60`,
  );
  const mutes = await tx.query<ChatModeration['mutes'][number] & Record<string, unknown>>(
    `SELECT ${person('u')} AS person,m.muted_until AS until FROM poetry_social_mutes m JOIN shijing_users u ON u.id=m.user_id WHERE muted_until>now()`,
  );
  return { publicMessages: open.rows, reports: reports.rows, mutes: mutes.rows };
}

export async function writeModeration(
  tx: Queryable,
  me: string,
  action: z.infer<typeof moderationAction>,
) {
  if (action.action === 'dismiss') {
    await tx.query(
      'UPDATE poetry_social_reports SET resolved_at=now(),resolved_by=$2 WHERE id=$1 AND resolved_at IS NULL',
      [action.reportId, me],
    );
  } else if (action.action === 'mute') {
    if (action.target === me) throw new AccountRequestError(400, '不能禁言当前账号。');
    await tx.query(
      `INSERT INTO poetry_social_mutes(user_id,muted_until)
       VALUES($1,now()+interval '1 hour') ON CONFLICT(user_id) DO UPDATE SET muted_until=excluded.muted_until`,
      [action.target],
    );
    await wake(tx, [action.target]);
  } else if (action.action === 'unmute') {
    await tx.query('DELETE FROM poetry_social_mutes WHERE user_id=$1', [action.target]);
    await wake(tx, [action.target]);
  } else {
    const { rows } = await tx.query<{ sender: string; recipient: string | null }>(
      `UPDATE poetry_social_messages m SET hidden_at=now(),hidden_by=$2 WHERE id=$1 AND hidden_at IS NULL
       AND (m.recipient IS NULL OR EXISTS (
         SELECT 1 FROM poetry_social_reports r WHERE r.id=$3 AND r.message_id=m.id AND r.resolved_at IS NULL
       )) RETURNING sender,recipient`,
      [action.messageId, me, action.reportId ?? null],
    );
    if (!rows[0]) throw new AccountRequestError(404, '消息已处理或没有可处理的举报。');
    await tx.query(
      'UPDATE poetry_social_reports SET resolved_at=now(),resolved_by=$2 WHERE message_id=$1 AND resolved_at IS NULL',
      [action.messageId, me],
    );
    await wake(tx, rows[0].recipient ? [rows[0].sender, rows[0].recipient] : null);
  }
  return { ok: true };
}
