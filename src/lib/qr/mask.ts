/**
 * Secrets inside a QR's content are never shown to the platform admin or stored from visitors (owner's admin view,
 * 5 Dec 2026; security rule: no compromise): a Wi-Fi password becomes dots, in the encoded text and in content fields.
 */
export const MASK = '••••••';

/** `WIFI:T:WPA;S:Home;P:secret;;` -> `WIFI:T:WPA;S:Home;P:••••••;;` (escaped `\;` inside the password included). */
export function maskPayload(data: string): string {
  if (!/^WIFI:/i.test(data)) return data;
  return data.replace(/(^WIFI:|;)P:(?:\\.|[^;\\])*/i, (_m, lead: string) => `${lead}P:${MASK}`);
}

const SECRET_KEY = /pass(word|phrase)?|secret|pin|token/i;

/** Content fields: any password-like value becomes dots (one level deep, as content is stored). */
export function maskContent(content: unknown): Record<string, unknown> {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return {};
  return Object.fromEntries(
    Object.entries(content as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) && v ? MASK : v]),
  );
}
