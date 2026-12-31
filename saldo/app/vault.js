// Version 2 fixes all parameters. Never accept KDF settings from a file.
export const Vault = (() => {
  const utf = new TextEncoder();
  const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  function encode(data) {
    let s = '';
    const a = new Uint8Array(data);
    for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
    return btoa(s);
  }
  const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function create(password, salt = encode(bytes(16))) {
    const raw = decode(salt);
    if (raw.length !== 16) throw Error('Bad salt');
    const material = await crypto.subtle.importKey('raw', utf.encode(password), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: raw, iterations: 600000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    return { salt, key };
  }
  async function seal(session, value) {
    const iv = bytes(12);
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      session.key,
      utf.encode(JSON.stringify(value)),
    );
    return JSON.stringify({ version: 2, salt: session.salt, iv: encode(iv), data: encode(ciphertext) });
  }
  async function open(password, raw) {
    const { version, salt, iv, data } = JSON.parse(raw);
    if (version !== 2 || typeof salt !== 'string' || decode(iv).length !== 12) throw Error('Bad format');
    const session = await create(password, salt);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, session.key, decode(data));
    const value = JSON.parse(new TextDecoder().decode(plain));
    if (!['demo', 'personal'].includes(value.active)) throw Error('Bad profile');
    for (const name of ['demo', 'personal']) {
      const p = value[name];
      if (![p.transactions, p.recurring, p.state.accounts, p.state.payments].every(Array.isArray))
        throw Error('Bad data');
    }
    return { session, value };
  }
  /** Throws unless what was stored opens with the key in use. */
  async function check(session, raw) {
    const { iv, data } = JSON.parse(raw);
    JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, session.key, decode(data)),
      ),
    );
  }
  return { create, seal, open, check };
})();
