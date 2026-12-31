import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vault } from '../../app/vault.js';

// Written by the previous Saldo with this invented passphrase.
const old = await readFile(new URL('./old-vault.json', import.meta.url), 'utf8');

test('a vault made by the previous Saldo opens with everything in it', async () => {
  const { value } = await Vault.open('an invented passphrase', old);
  assert.equal(value.personal.state.documents[0].bank, 'santander');
  assert.equal(value.personal.state.mailHistory.length, 1);
  assert.equal(value.personal.transactions[0].name, 'Written by hand');
});

test('a wrong passphrase does not open it', async () => {
  await assert.rejects(Vault.open('another passphrase!', old));
});

test('what is saved opens again', async () => {
  const session = await Vault.create('an invented passphrase');
  const { value } = await Vault.open('an invented passphrase', old);
  assert.deepEqual(
    (await Vault.open('an invented passphrase', await Vault.seal(session, value))).value,
    value,
  );
});
