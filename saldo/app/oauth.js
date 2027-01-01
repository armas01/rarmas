import { NAMES } from './institutions.js';
import { service } from './settings.js';
const GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
// Reading any file, and adding new ones. With these two Saldo cannot change or delete a file it did not make.
const DRIVE = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];
const info = document.getElementById('info'),
  button = document.getElementById('authorize');
const say = (text, state = '') => {
  info.textContent = text;
  info.dataset.state = state;
};
document.body.classList.toggle('dark', matchMedia('(prefers-color-scheme: dark)').matches);
document.getElementById('senders').textContent =
  `Only from ${NAMES.slice(0, -1).join(', ')} and ${NAMES.at(-1)}.`;
const nonce = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
if (/^[0-9a-f-]{36}$/.test(nonce)) {
  const channel = new BroadcastChannel('saldo-' + nonce);
  const sdk = document.createElement('script');
  sdk.src = 'https://accounts.google.com/gsi/client';
  sdk.onerror = () =>
    say('Google could not load. Check your connection and open this again from Saldo.', 'bad');
  sdk.onload = () => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: service.client,
      scope: [GMAIL, ...DRIVE].join(' '),
      include_granted_scopes: false,
      callback: (r) => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, GMAIL)) {
          say(
            'Gmail was not ticked, so Saldo cannot find your statements. Press the button and tick every box.',
            'bad',
          );
          return;
        }
        channel.postMessage({
          token: r.access_token,
          seconds: Number(r.expires_in),
          drive: google.accounts.oauth2.hasGrantedAllScopes(r, ...DRIVE),
        });
        say('Connected. Going back to Saldo.', 'good');
        button.disabled = true;
        setTimeout(() => window.close(), 600);
      },
      error_callback: () =>
        say('Google’s window closed before finishing. Press the button to try again.', 'bad'),
    });
    button.disabled = false;
    say('Access ends by itself within an hour.');
    button.onclick = () => client.requestAccessToken();
  };
  document.head.append(sdk);
} else {
  document.getElementById('tip').hidden = button.hidden = true;
  say('To connect, open Saldo and press Update my accounts.');
}
