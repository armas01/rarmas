import { service } from './settings.js';
const scope = 'https://www.googleapis.com/auth/gmail.readonly';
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
      scope,
      include_granted_scopes: false,
      callback: (r) => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, scope)) {
          info.textContent = 'Gmail read access was not granted.';
          return;
        }
        channel.postMessage({ token: r.access_token, seconds: Number(r.expires_in) });
        info.textContent = 'Return to Saldo.';
        button.disabled = true;
        setTimeout(() => window.close(), 600);
      },
      error_callback: () => (info.textContent = 'Google sign-in did not complete. Please retry.'),
    });
    button.disabled = false;
    info.textContent = 'Access expires automatically. No mail is modified.';
    button.onclick = () => client.requestAccessToken();
  };
  document.head.append(sdk);
} else info.textContent = 'Start from Accounts, in Saldo.';
