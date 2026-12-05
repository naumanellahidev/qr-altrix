import { beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

/**
 * Owner's acceptance test (5 Dec 2026): a short code is never re-assigned to a different owner after ANY kind of
 * deletion. Runs every real migration on an embedded Postgres and checks the RetiredCode trigger, which is what
 * makes it hold for every path — a single delete, a permanent delete, a workspace or account cascade, a rename.
 */
let db: PGlite;
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

async function makeUser(id: string) {
  await q(`INSERT INTO "User" (id, email, "updatedAt") VALUES ($1, $2, now())`, [id, `${id}@x.test`]);
  await q(`INSERT INTO "Workspace" (id, name, slug, "ownerId", "updatedAt") VALUES ($1, $1, $1, $2, now())`, [`ws_${id}`, id]);
}
async function makeCode(id: string, ws: string, shortCode: string, slug: string | null = null) {
  await q(
    `INSERT INTO "QRCode" (id, "workspaceId", name, kind, type, content, "shortCode", slug, "updatedAt")
     VALUES ($1, $2, $1, 'DYNAMIC', 'WEBSITE', '{"url":"https://a.example"}', $3, $4, now())`,
    [id, ws, shortCode, slug],
  );
}
const retired = async (code: string) => (await q<{ workspaceId: string; reason: string }>(`SELECT * FROM "RetiredCode" WHERE code = $1`, [code]))[0];

beforeAll(async () => {
  db = new PGlite();
  const dir = join(process.cwd(), 'prisma', 'migrations');
  for (const m of readdirSync(dir).filter((d) => !d.endsWith('.toml')).sort()) {
    await db.exec(readFileSync(join(dir, m, 'migration.sql'), 'utf8'));
  }
}, 60_000);

describe('short codes are never re-issued (RetiredCode trigger)', () => {
  it('a deleted code keeps its short code and platform link retired for its workspace', async () => {
    await makeUser('u1');
    await makeCode('c1', 'ws_u1', 'AbC1234', 'wedding-invite');
    await q(`DELETE FROM "QRCode" WHERE id = 'c1'`);
    expect(await retired('abc1234')).toMatchObject({ workspaceId: 'ws_u1', reason: 'deleted' });
    expect(await retired('wedding-invite')).toMatchObject({ workspaceId: 'ws_u1' });
  });

  it('deleting the whole account (cascade through the workspace) retires every code', async () => {
    await makeUser('u2');
    await makeCode('c2', 'ws_u2', 'Zz99999', 'menu');
    await makeCode('c3', 'ws_u2', 'Yy88888');
    await q(`DELETE FROM "User" WHERE id = 'u2'`);
    expect(await q(`SELECT id FROM "QRCode" WHERE "workspaceId" = 'ws_u2'`)).toHaveLength(0);
    expect(await retired('zz99999')).toBeTruthy();
    expect(await retired('menu')).toBeTruthy();
    expect(await retired('yy88888')).toBeTruthy();
  });

  it('a renamed link is retired too (it may already be printed)', async () => {
    await makeUser('u3');
    await makeCode('c4', 'ws_u3', 'Qq77777', 'old-name');
    await q(`UPDATE "QRCode" SET slug = 'new-name' WHERE id = 'c4'`);
    expect(await retired('old-name')).toMatchObject({ workspaceId: 'ws_u3', reason: 'renamed' });
  });

  it('the "is it taken" query sees retired values and any case of a live one', async () => {
    const taken = async (v: string, ws: string | null) => {
      const live = await q(
        `SELECT id FROM "QRCode" WHERE (lower("shortCode") = $1 OR (lower(slug) = $1 AND "customDomainId" IS NULL)) LIMIT 1`,
        [v.toLowerCase()],
      );
      const r = await retired(v.toLowerCase());
      return live.length > 0 || Boolean(r && r.workspaceId !== ws);
    };
    expect(await taken('MENU', 'ws_other')).toBe(true); // retired from a deleted account
    expect(await taken('old-name', 'ws_u3')).toBe(false); // its own workspace may reuse it
    expect(await taken('NEW-NAME', 'ws_other')).toBe(true); // live, other case
    expect(await taken('fresh-link', 'ws_other')).toBe(false);
  });
});
