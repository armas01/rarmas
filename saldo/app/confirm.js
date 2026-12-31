const code = new URLSearchParams(location.search).get('code');
history.replaceState(null, '', location.pathname);
const channel = new BroadcastChannel('saldo-email-verification');
const info = document.getElementById('info');
info.textContent =
  'Open the link in the same browser, keeping your original Saldo tab unlocked. If the link expired, request a new one.';
if (code) {
  channel.onmessage = (e) => {
    if (e.data === 'ready') info.textContent = 'Storage connected. Return to the original Saldo tab.';
  };
  channel.postMessage({ code });
}
