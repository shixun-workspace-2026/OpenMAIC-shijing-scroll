import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { ownerApiError, ownerJson } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { loadPersonalStudyForOwner } from '@/lib/server/personal-study';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });
  return withRequestOwner(request, async ({ ownerId }, headers) => {
    headers.set('cache-control', 'no-store');
    try {
      // Personal works must stay owned even if a host exposes a shared library.
      const payload = await loadPersonalStudyForOwner(ownerId);
      return ownerJson(payload, 200, headers);
    } catch {
      return ownerApiError('INTERNAL_ERROR', 500, '书斋暂时无法加载，请稍后重试。', headers);
    }
  });
}
