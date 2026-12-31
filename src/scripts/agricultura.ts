import type { SupabaseClient } from '@supabase/supabase-js';
import cfg from '../data/privado.json';
import { forgetDevice } from './card-shared';
import { getClient, refreshRefused, verifyOwner } from './owner/client';
import { RETURN_KEY, safeReturnPath } from './owner/session';

declare global {
  interface Window {
    /** Native import(), declared inline in the page so Vite adds no shared preload helper. */
    importar: (url: string) => Promise<{
      default: (
        sb: SupabaseClient,
        raiz: HTMLElement,
        llamar: (m: string) => Promise<Response>,
      ) => Promise<void>;
    }>;
  }
}

const raiz = document.querySelector<HTMLElement>('[data-raiz]')!;
const estado = document.querySelector<HTMLElement>('[data-estado]')!;
const entrar = document.querySelector<HTMLButtonElement>('[data-entrar]')!;

function pedirEntrada(texto: string) {
  estado.textContent = texto;
  entrar.hidden = false;
}

async function iniciar() {
  const fallo = new URLSearchParams(location.search).has('error') || location.hash.includes('error=');
  const sb = getClient();
  // A deliberate way out, the panel's own button included, forgets the device whatever happens.
  const salir = sb.auth.signOut.bind(sb.auth);
  sb.auth.signOut = (options) => {
    forgetDevice(window);
    return salir(options);
  };
  // auth-js also signs out after a rate limit or server fault, which must not forget the device.
  sb.auth.onAuthStateChange((event) => event === 'SIGNED_OUT' && refreshRefused() && forgetDevice(window));
  const aqui = `${location.origin}/agricultura/`;
  entrar.addEventListener('click', async () => {
    entrar.disabled = true;
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: aqui, queryParams: { prompt: 'select_account' } },
    });
    if (error) {
      entrar.disabled = false;
      estado.textContent = 'No se pudo abrir Google. Prueba de nuevo.';
    }
  });

  const { data } = await sb.auth.getSession();
  if (location.search || location.hash) history.replaceState(null, '', location.pathname);
  // Where a sign-in started on another page. Read once, whatever happens next.
  const vuelta = safeReturnPath(sessionStorage.getItem(RETURN_KEY));
  sessionStorage.removeItem(RETURN_KEY);
  if (!data.session) {
    pedirEntrada(fallo ? 'Esa cuenta no tiene acceso.' : 'Entra con la cuenta autorizada.');
    return;
  }
  if (vuelta) {
    if ((await verifyOwner(sb)) === 'denied') pedirEntrada('Esa cuenta no tiene acceso.');
    else location.replace(vuelta);
    return;
  }
  const llamar = async (method: string) => {
    const { data: s } = await sb.auth.getSession();
    return fetch(`${cfg.url}/functions/v1/panel`, {
      method,
      headers: { apikey: cfg.key, authorization: `Bearer ${s.session?.access_token ?? ''}` },
    });
  };
  const res = await llamar('GET');
  if (res.status === 403) {
    await sb.auth.signOut();
    pedirEntrada('Esa cuenta no tiene acceso.');
    return;
  }
  if (!res.ok) throw new Error(`panel ${res.status}`);
  const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  const panel = await window.importar(url);
  URL.revokeObjectURL(url);
  await panel.default(sb, raiz, llamar);
}

iniciar().catch(() => {
  estado.textContent = 'No se pudo cargar. Recarga la página en un momento.';
});
