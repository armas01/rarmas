// Encrypted statements on this device and, if you sign in, an encrypted copy in Supabase.
import { service } from './settings.js';
import { Vault } from './vault.js';

const utf8 = new TextEncoder();
const LABEL = utf8.encode('saldo.pdf.1');
export const hex = async (value) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', typeof value === 'string' ? utf8.encode(value) : value),
    ),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('');

/** Reads or writes one encrypted file kept by the browser. */
export function deviceFile(name, value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('saldo-docs', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('files', value ? 'readwrite' : 'readonly');
      const op = value ? tx.objectStore('files').put(value, name) : tx.objectStore('files').get(name);
      tx.oncomplete = () => (db.close(), resolve(op.result));
      tx.onabort = () => (db.close(), reject(tx.error));
    };
  });
}
export async function lockFile(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: LABEL }, key, bytes);
  return new Blob([iv, cipher], { type: 'application/octet-stream' });
}
export async function unlockFile(key, blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: LABEL },
      key,
      bytes.slice(12),
    ),
  );
}

let client;
export const cloud = { user: null };
async function connect() {
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(service.url, service.key, {
      auth: {
        flowType: 'pkce',
        persistSession: false,
        detectSessionInUrl: false,
        autoRefreshToken: false,
        storageKey: 'saldo-storage-auth',
      },
    });
  }
  return client;
}
export async function sendLink(email) {
  const { error } = await (
    await connect()
  ).auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/saldo/confirm.html` } });
  if (error) throw Error('The link could not be sent. Check the address, or wait a minute.');
}
/** Waits for the confirmation page, open in another tab, to pass on its code. */
export function listenForLink(done) {
  const channel = new BroadcastChannel('saldo-email-verification');
  channel.onmessage = async ({ data }) => {
    if (!client || !data?.code) return;
    const { data: answer, error } = await client.auth.exchangeCodeForSession(data.code);
    if (error || !answer.user)
      return done(Error('That link expired or was opened in another browser. Ask for a new one.'));
    cloud.user = answer.user.id;
    channel.postMessage('ready');
    done();
  };
}
const bucket = async () => (await connect()).storage.from('saldo-vault');
function pathOf(file) {
  if (!/^[0-9a-f-]{36}\.bin$/.test(file.name)) throw Error('Invalid file');
  return `${cloud.user}/${file.name}`;
}
async function fetchBlob(path) {
  const { data, error } = await (await bucket()).download(path);
  if (error || !data) throw Error('The private copy could not be read.');
  return data;
}
/** The bytes of a saved statement, from this device or from the private copy. Null when neither has it. */
export async function statementBytes(file, key) {
  const blob =
    (await deviceFile(file.name)) ?? (cloud.user && file.uploaded ? await fetchBlob(pathOf(file)) : null);
  return blob ? unlockFile(key, blob) : null;
}

/** What may leave the device: never the RUT, nor the pairing of the old connector. */
export function forCloud(store) {
  const copy = structuredClone(store);
  delete copy.personal.state.pdfId;
  delete copy.personal.state.secrets;
  delete copy.pairing;
  delete copy.mailbox;
  return copy;
}
/** Uploads what is new, reading each file back before trusting it. */
export async function backUp({ store, session, saveStore }) {
  const files = await bucket();
  for (const f of store.personal.state.documents ?? []) {
    if (f.uploaded) continue;
    const local = await deviceFile(f.name);
    if (!local) continue;
    const { error } = await files.upload(pathOf(f), local, {
      upsert: false,
      contentType: 'application/octet-stream',
    });
    if (error && !/exist|duplicate/i.test(error.message))
      throw Error('Private storage refused a file. Sign in with the owner’s email.');
    if (
      (await hex(await (await fetchBlob(pathOf(f))).arrayBuffer())) !== (await hex(await local.arrayBuffer()))
    )
      throw Error('A copy did not match. Nothing was lost; try again.');
    f.uploaded = true;
  }
  const text = await Vault.seal(session, forCloud(store));
  const path = `${cloud.user}/vault-${Date.now()}.json`;
  const { error } = await files.upload(path, new Blob([text], { type: 'application/octet-stream' }), {
    upsert: false,
  });
  if (error || (await (await fetchBlob(path)).text()) !== text)
    throw Error('The private copy could not be made. Try again.');
  store.personal.state.lastCloud = Date.now();
  await saveStore();
}
export async function listBackups() {
  const { data, error } = await (
    await bucket()
  ).list(cloud.user, { limit: 100, search: 'vault-', sortBy: { column: 'name', order: 'desc' } });
  if (error) throw Error('The private copies could not be listed.');
  return data.map((f) => f.name).filter((n) => /^vault-\d{13}\.json$/.test(n));
}
export const readBackup = (name) => fetchBlob(`${cloud.user}/${name}`);
export function disconnect() {
  client?.auth.stopAutoRefresh();
  client = undefined;
  cloud.user = null;
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20_000);
}
