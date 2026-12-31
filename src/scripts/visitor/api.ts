import { analytics } from '../../data/site.json';

/** Calls one of the database's visitor functions. True when it was done. */
export async function call(win: Window, name: string, args: object, keepalive = false): Promise<boolean> {
  // Trying the banner on a computer (?demo) never writes to the real database.
  if (win.location.hostname !== analytics.host) return true;
  try {
    const res = await win.fetch(`${analytics.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      keepalive,
      headers: { apikey: analytics.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    return res.ok;
  } catch {
    return false;
  }
}
