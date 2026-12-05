import { getAuthContext } from '@/lib/auth';
import { ok, withApi } from '@/lib/api/respond';

/**
 * GET /api/auth/ping — the dashboard calls this while someone is actually working (typing, tapping), so the idle
 * sign-out only happens when the app is really left alone (owner, 5 Dec 2026: signed out mid-edit after 2 hours in
 * the editor, which makes no server calls). Reading the session refreshes its last-access time.
 */
export const GET = withApi(async () => {
  const auth = await getAuthContext();
  return ok({ signedIn: Boolean(auth) });
});

export const dynamic = 'force-dynamic';
