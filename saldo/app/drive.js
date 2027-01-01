// Google Drive, both ways: reads Personal/payslips and Personal/statements, and files there what the banks emailed.
// Google lets Saldo add files anywhere, but only change what Saldo itself made. It never changes or deletes anything.
import { bankName, typeName } from './banks.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
const FOLDER = 'application/vnd.google-apps.folder';
const HOME = 'Personal';
const BIGGEST = 12_000_000;
const RETRIES = 5;
const FOLDERS = {
  santander: 'Santander',
  chile: 'Banco de Chile',
  bice: 'BICE',
  tenpo: 'Tenpo',
  falabella: 'CMR Falabella',
  fintual: 'Fintual',
};

const same = (a, b) => a.trim().toLowerCase() === b.toLowerCase();
export const folderOf = (s) =>
  s.bank === 'bice' && s.type === 'investment' ? 'BICE Inversiones' : (FOLDERS[s.bank] ?? bankName(s.bank));
export const bankOfFolder = (name) =>
  same(name, 'BICE Inversiones')
    ? 'bice'
    : (Object.entries(FOLDERS).find(([, f]) => same(name, f))?.[0] ?? '');
export const fileName = (s) =>
  `${new Date(s.end * 86400000).toISOString().slice(0, 10)} ${[bankName(s.bank), typeName(s.type).toLowerCase(), s.last4, s.bank === 'fintual' && s.closing === null && 'movements'].filter(Boolean).join(' ')}.pdf`;

/** `without` marks the refusals an update can go on without: Drive is turned off, or was not allowed. */
function problem(status, body) {
  const reason = `${body?.error?.errors?.[0]?.reason ?? ''} ${body?.error?.details?.find((d) => d.reason)?.reason ?? ''}`;
  const limit = status === 429 || (status === 403 && /rate.?limit/i.test(reason));
  const make = (message, over) =>
    Object.assign(Error(message), { status, retry: limit || !status || status >= 500, ...over });
  if (limit) return make('Google Drive asked to slow down. Try again in a few minutes.');
  if (status === 401) return make('Google access expired. Try again to reconnect.', { reconnect: true });
  if (status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(reason))
    return make('The Google Drive API is turned off in Saldo’s Google project.', { without: true });
  if (status === 403 && /storageQuota/i.test(reason))
    return make('Your Google Drive is full.', { without: true });
  if (status === 403) return make('Google did not allow using Drive.', { without: true });
  if (!status || status >= 500)
    return make('Google Drive is not answering. Check your connection and try again.');
  return make(`Google Drive refused the request (${status}).`);
}

export function createDrive({
  token,
  signal,
  fetch = (...a) => globalThis.fetch(...a),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  let home = null;
  let place = null;
  let folders = new Map(); // bank folders, by name in lower case
  const there = new Set(); // what is already filed, by hash and by reference

  async function ask(url, options = {}, read = (r) => r.json()) {
    for (let attempt = 0; ; attempt++) {
      let res = null;
      try {
        const limit = AbortSignal.timeout(60_000);
        res = await fetch(url, {
          ...options,
          headers: { ...options.headers, Authorization: `Bearer ${token()}` },
          credentials: 'omit',
          cache: 'no-store',
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
        });
        if (res.ok) return await read(res);
      } catch (error) {
        if (signal?.aborted) throw error;
        res = null;
      }
      const error = problem(res?.status ?? 0, res ? await res.json().catch(() => null) : null);
      if (!error.retry || attempt >= RETRIES) throw error;
      await wait(1000 * 2 ** attempt);
      signal?.throwIfAborted();
    }
  }
  async function children(parent, isFolder) {
    const out = [];
    let page = '';
    do {
      const params = new URLSearchParams({
        q: `'${parent}' in parents and mimeType = '${isFolder ? FOLDER : 'application/pdf'}' and trashed = false`,
        fields: 'nextPageToken,files(id,name,size,sha256Checksum,modifiedTime,appProperties)',
        pageSize: 200,
        ...(page && { pageToken: page }),
      });
      const answer = await ask(`${API}?${params}`);
      out.push(...(answer.files ?? []));
      page = answer.nextPageToken;
    } while (page);
    return out;
  }
  /** Google gives the id first, so a request sent twice still makes one file. */
  async function create(meta, bytes) {
    const { ids } = await ask(`${API}/generateIds?count=1&space=drive`);
    const edge = `saldo-${crypto.randomUUID()}`;
    const type = bytes ? 'application/pdf' : FOLDER;
    const body = new Blob([
      `--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ ...meta, id: ids[0], mimeType: type })}\r\n--${edge}\r\nContent-Type: ${bytes ? type : 'application/octet-stream'}\r\n\r\n`,
      bytes ?? '',
      `\r\n--${edge}--`,
    ]);
    try {
      await ask(UPLOAD, {
        method: 'POST',
        body,
        headers: { 'Content-Type': `multipart/related; boundary=${edge}` },
      });
    } catch (error) {
      if (error.status !== 409) throw error;
    }
    return ids[0];
  }

  /** Every PDF in the two places. `mine`: filed by Saldo, so its email was already read. */
  async function list() {
    home = (await children('root', true)).find((f) => same(f.name, HOME))?.id ?? null;
    const inside = home ? await children(home, true) : [];
    const payslips = inside.find((f) => same(f.name, 'payslips'));
    place = inside.find((f) => same(f.name, 'statements'))?.id ?? null;
    const banks = place ? await children(place, true) : [];
    folders = new Map(banks.map((f) => [f.name.trim().toLowerCase(), f.id]));
    const files = [];
    for (const [parent, bank, payslip = false] of [
      ...(payslips ? [[payslips.id, '', true]] : []),
      ...(place ? [[place, '']] : []),
      ...banks.map((f) => [f.id, bankOfFolder(f.name)]),
    ]) {
      for (const f of await children(parent, false)) {
        if (f.sha256Checksum) there.add(f.sha256Checksum);
        if (f.appProperties?.saldo) there.add(f.appProperties.saldo);
        if (Number(f.size ?? 0) > BIGGEST) continue;
        files.push({
          id: f.id,
          name: f.name,
          bank,
          payslip,
          hash: f.sha256Checksum ?? '',
          day: Math.floor(Date.parse(f.modifiedTime) / 86400000),
          mine: !!f.appProperties?.saldo,
        });
      }
    }
    return { files, payslips: !!payslips };
  }
  const download = (id) =>
    ask(`${API}/${encodeURIComponent(id)}?alt=media`, {}, async (r) => new Uint8Array(await r.arrayBuffer()));

  async function file({ ref, bytes, hash, statement }) {
    if (there.has(hash) || there.has(ref)) return 'there';
    home ??= await create({ name: HOME, parents: ['root'] });
    place ??= await create({ name: 'statements', parents: [home] });
    const name = folderOf(statement);
    const key = name.toLowerCase();
    if (!folders.has(key)) folders.set(key, await create({ name, parents: [place] }));
    await create(
      { name: fileName(statement), parents: [folders.get(key)], appProperties: { saldo: ref } },
      bytes,
    );
    there.add(hash).add(ref);
    return 'filed';
  }
  return { list, download, file };
}
