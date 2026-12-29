import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  dispatchAlertWebhook,
  readAlertConfig,
  saveAlertConfig,
} from '@/lib/server/observability';

export const runtime = 'nodejs';

const settingsSchema = z.object({
  enabled: z.boolean(),
  webhookUrl: z.string().trim().max(500).default(''),
  errorRateThresholdPct: z.coerce.number().int().min(1).max(100),
  consecutiveFailureThreshold: z.coerce.number().int().min(1).max(50),
  p95LatencyThresholdMs: z.coerce.number().int().min(500).max(120_000),
  cooldownMinutes: z.coerce.number().int().min(1).max(1440),
});

const testSchema = z.object({
  webhookUrl: z.string().trim().max(500).optional(),
});

export async function PUT(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AccountRequestError(400, '配置格式无效。');
    }
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      throw new AccountRequestError(400, '告警阈值参数超出有效范围。');
    }

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new AccountRequestError(503, '未连接持久化数据库。');
    }
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    try {
      const config = await saveAlertConfig(pool, parsed.data);
      return { ok: true, config };
    } catch (err) {
      throw new AccountRequestError(400, err instanceof Error ? err.message : '保存告警配置失败。');
    }
  });
}

export async function POST(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      // Allow empty body to test saved webhook URL
    }
    const parsed = testSchema.safeParse(body);
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new AccountRequestError(503, '未连接持久化数据库。');
    }
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    const saved = await readAlertConfig(pool);
    const targetUrl = (parsed.success && parsed.data.webhookUrl) || saved.webhookUrl;
    if (!targetUrl) {
      throw new AccountRequestError(400, '请先填写 Webhook 地址（支持飞书 / 钉钉 / 企业微信 / 通用 Webhook）。');
    }
    const result = await dispatchAlertWebhook(
      targetUrl,
      '告警通道连通性测试',
      '这是一条来自诗境管理后台「系统监控」的测试告警，收到即表示 Webhook 配置成功。',
    );
    if (!result.ok) {
      throw new AccountRequestError(502, result.error || '测试告警发送失败。');
    }
    return { ok: true, status: result.status };
  });
}
