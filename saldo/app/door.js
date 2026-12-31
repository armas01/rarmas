// The door: the same check as the Visitors page. The database says who the owner is, and only then is Saldo downloaded.
import { OWNER_KEY, read } from '../../src/scripts/card-shared.ts';
import { AUTH_KEY, hasStoredSession } from '../../src/scripts/owner/session.ts';

const say = document.getElementById('doorSays');
const button = document.getElementById('doorButton');

function shut(text, label, action) {
  say.textContent = text;
  button.textContent = label;
  button.hidden = false;
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await action();
    } catch {
      button.disabled = false;
      say.textContent = 'Google could not open. Check your connection and try again.';
    }
  };
}
const askSignIn = () =>
  shut('Sign in with the owner’s account to continue.', 'Sign in', async () =>
    (await import('../../src/scripts/owner/client.ts')).signIn(window),
  );

async function enter() {
  await import('./app.js');
  document.body.classList.remove('shut');
  document.getElementById('password').focus();
  // A sign-out in another tab closes this one too.
  window.addEventListener('storage', (e) => {
    if ((e.key === AUTH_KEY || e.key === null) && !hasStoredSession(window)) location.reload();
  });
}

async function check() {
  if (!hasStoredSession(window)) return askSignIn();
  say.textContent = 'Checking that it’s you…';
  let verdict = 'offline';
  try {
    const { getClient, verifyOwner } = await import('../../src/scripts/owner/client.ts');
    verdict = await verifyOwner(getClient());
    // Without a connection, a device the database already confirmed still opens. The vault keeps its passphrase.
    if (verdict === 'owner' || (verdict === 'offline' && read(window, OWNER_KEY))) return await enter();
  } catch {
    verdict = 'offline';
  }
  if (verdict === 'denied') askSignIn();
  else
    shut('It could not be checked that it’s you. Try again when you have a connection.', 'Try again', () =>
      location.reload(),
    );
}
check();
