import { accountRoute, accountTransaction } from '@/lib/server/shijing-account-route';

export const runtime = 'nodejs';

export function GET(request: Request) {
  return accountRoute(() => accountTransaction(request, {}, async () => {
    // Deployments can supply their own ICE servers. Local peers can connect directly.
    let iceServers: RTCIceServer[] = [];
    if (process.env.SHIJING_CALL_ICE_SERVERS) {
      const data: unknown = JSON.parse(process.env.SHIJING_CALL_ICE_SERVERS);
      if (Array.isArray(data)) iceServers = data;
    }
    return { iceServers };
  }));
}
