import { resolveActor, actorCan } from '@/lib/api/actor';
import { restoreQrCode } from '@/lib/qr/service';
import { fail, ok, withApi } from '@/lib/api/respond';

type Context = { params: Promise<{ id: string }> };

/** POST /api/v1/qr/:id/restore — brings a deleted code back; its link works again at once. */
export const POST = withApi(async (request: Request, context: Context) => {
  const { id } = await context.params;
  const result = await resolveActor(request);
  if (!result.ok) return fail(result.error, result.status, { headers: result.headers });
  const { actor } = result;
  if (!actorCan(actor, 'qr.delete')) return fail('This key cannot restore QR codes', 403);
  await restoreQrCode(id, {
    workspaceId: actor.workspaceId,
    userId: actor.userId,
    headers: request.headers,
    source: actor.kind === 'apiKey' ? 'api' : 'dashboard',
  });
  return ok({ restored: true });
});
