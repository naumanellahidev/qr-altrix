import { prisma } from '@/lib/db';
import { getAuthContext } from '@/lib/auth';
import { logSecurity } from '@/lib/audit';
import { ok, notFound, unauthorized, withApi } from '@/lib/api/respond';

/** The signed-in person's fingerprint devices (to remove a lost phone). */
export const GET = withApi(async () => {
  const auth = await getAuthContext();
  if (!auth) return unauthorized();
  const passkeys = await prisma.passkey.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, credentialId: true, deviceName: true, createdAt: true, lastUsedAt: true },
  });
  return ok({ passkeys });
});

export const DELETE = withApi(async (request: Request) => {
  const auth = await getAuthContext();
  if (!auth) return unauthorized();
  const id = new URL(request.url).searchParams.get('id') ?? '';
  const removed = await prisma.passkey.deleteMany({ where: { id, userId: auth.user.id } });
  if (removed.count === 0) return notFound('That device was not found');
  await logSecurity({
    type: 'PASSKEY_REMOVED',
    userId: auth.user.id,
    workspaceId: auth.workspace.id,
    email: auth.user.email,
    headers: request.headers,
  });
  return ok({ removed: true });
});

export const dynamic = 'force-dynamic';
