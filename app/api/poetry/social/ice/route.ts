import { z } from 'zod';
import { accountRoute, accountTransaction, AccountRequestError } from '@/lib/server/shijing-account-route';

export const runtime = 'nodejs';

const iceUrl = z.string().max(512).regex(/^(?:stun|stuns|turn|turns):\S+$/i);
const iceConfig = z.array(z.object({
  urls: z.union([iceUrl, z.array(iceUrl).min(1).max(8)]),
  username: z.string().min(1).max(256).optional(),
  credential: z.string().min(1).max(256).optional(),
}).refine((server) =>
  ![server.urls].flat().some((url) => /^turns?:/i.test(url)) ||
  Boolean(server.username && server.credential),
)).max(8);

export function GET(request: Request) {
  return accountRoute(() => accountTransaction(request, {}, async () => {
    // Deployments can supply their own ICE servers. Local peers can connect directly.
    const config = process.env.SHIJING_CALL_ICE_SERVERS;
    if (!config) return { iceServers: [] };
    try {
      return { iceServers: iceConfig.parse(JSON.parse(config)) };
    } catch {
      throw new AccountRequestError(503, "通话服务器暂不可用，请稍后重试或先发送文字消息。");
    }
  }));
}
