// The visitor's token: a random id in a cookie, there only after they press Accept.
export const COOKIE = 'visitor';
const DAYS = 90;

export function readToken(doc: Document): string | null {
  return /(?:^|; )visitor=([0-9a-f-]{36})(?:;|$)/.exec(doc.cookie)?.[1] ?? null;
}

/** Each visit renews it, so it ends 90 days after the last one. */
export function keepToken(doc: Document, token: string): void {
  const secure = doc.location.protocol === 'https:' ? '; Secure' : '';
  doc.cookie = `${COOKIE}=${token}; Max-Age=${DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
}

export function dropToken(doc: Document): void {
  doc.cookie = `${COOKIE}=; Max-Age=0; Path=/`;
}
