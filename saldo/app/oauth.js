import { service } from './settings.js';
const GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
// Reading any file, and adding new ones. With these two Saldo cannot change or delete a file it did not make.
const DRIVE = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];
const info = document.getElementById('info'),
  button = document.getElementById('authorize');
const nonce = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
if (/^[0-9a-f-]{36}$/.test(nonce)) {
  const channel = new BroadcastChannel('saldo-' + nonce);
  const sdk = document.createElement('script');
  sdk.src = 'https://accounts.google.com/gsi/client';
  sdk.onerror = () => (info.textContent = 'Google could not load. Check your connection.');
  sdk.onload = () => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: service.client,
      scope: [GMAIL, ...DRIVE].join(' '),
      include_granted_scopes: false,
      callback: (r) => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, GMAIL)) {
          info.textContent = 'Gmail read access was not granted.';
          return;
        }
        channel.postMessage({
          token: r.access_token,
          seconds: Number(r.expires_in),
          drive: google.accounts.oauth2.hasGrantedAllScopes(r, ...DRIVE),
        });
        info.textContent = 'Return to Saldo.';
        button.disabled = true;
        setTimeout(() => window.close(), 600);
      },
      error_callback: () => (info.textContent = 'Google sign-in did not complete. Please retry.'),
    });
    button.disabled = false;
    info.textContent = 'Access ends by itself within an hour.';
    button.onclick = () => client.requestAccessToken();
  };
  document.head.append(sdk);
} else info.textContent = 'Start from Accounts, in Saldo.';
