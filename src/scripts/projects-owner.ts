// The owner's projects: an "Open" link for the private card and the cards that exist only in the
// database. Loaded on demand, once the database has confirmed the owner. Admin text is English.
import type { SupabaseClient } from '@supabase/supabase-js';
import { onVerdict, safeReturnPath } from './owner/session';

interface Project {
  id: string;
  nombre: string;
  url: string | null;
  resumen: string | null;
  estado: string | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Only https addresses and paths on this site become links. */
function safeHref(url: string | null): string | null {
  if (url?.startsWith('https://')) return URL.canParse(url) ? url : null;
  return safeReturnPath(url);
}

function link(href: string, label: string, name: string): HTMLAnchorElement {
  const external = href.startsWith('https:');
  const a = el('a', 'go');
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noreferrer';
  }
  const arrow = el('span', 'arrow', external ? '↗' : '→');
  arrow.setAttribute('aria-hidden', 'true');
  // The space keeps the accessible name two words.
  a.append(el('span', '', label), ' ', el('span', 'visually-hidden', name), arrow);
  return a;
}

function card(p: Project, frame: DocumentFragment): HTMLLIElement {
  const href = safeHref(p.url);
  const li = el('li', href ? 'project linked' : 'project');
  li.dataset.project = p.id;
  li.setAttribute('data-owner-card', '');
  frame.querySelector('.placeholder')?.setAttribute('aria-label', `${p.nombre} photo coming soon`);

  const tags = el('div', 'tags');
  tags.lang = 'en';
  tags.append(el('p', 'badge', 'Private'));
  if (p.estado) tags.append(el('p', 'status', p.estado));
  const info = el('div', 'info');
  info.append(tags, el('h3', '', p.nombre));
  if (p.resumen) info.append(el('p', 'summary', p.resumen));
  if (href) info.append(link(href, href.startsWith('https:') ? 'Visit' : 'Open', p.nombre));
  li.append(frame, info);
  return li;
}

export async function showPrivate(sb: SupabaseClient): Promise<void> {
  const section = document.getElementById('projects');
  const list = section?.querySelector('ul');
  const slot = section?.querySelector<HTMLTemplateElement>('[data-project-slot]');
  if (!section || !list || !slot) return;

  const undo: (() => void)[] = [];
  let denied = false;
  onVerdict((v) => {
    if (v !== 'denied') return;
    denied = true;
    undo.splice(0).forEach((u) => u());
  });

  list.querySelectorAll<HTMLElement>('[data-owner-href]').forEach((badge) => {
    const host = badge.closest('li')!;
    const { ownerHref = '', ownerLabel = '' } = badge.dataset;
    const open = link(ownerHref, ownerLabel, host.querySelector('h3')!.textContent!);
    badge.replaceWith(open);
    host.classList.add('linked');
    undo.push(() => {
      open.replaceWith(badge);
      host.classList.remove('linked');
    });
  });

  const note = el('p', '');
  note.lang = 'en';
  note.setAttribute('role', 'status');
  list.after(note);
  undo.push(() => note.remove());

  try {
    const { data, error } = await sb
      .from('sitio_proyectos')
      .select('id,nombre,url,resumen,estado')
      .order('creado');
    if (denied) return;
    if (error) throw error;
    const shown = new Set([
      'rarmas',
      ...Array.from(list.children, (li) => (li as HTMLElement).dataset.project),
    ]);
    for (const p of data as Project[]) {
      if (shown.has(p.id)) continue;
      const li = card(p, slot.content.cloneNode(true) as DocumentFragment);
      list.append(li);
      undo.push(() => li.remove());
    }
  } catch {
    if (!denied) note.textContent = "Couldn't load private projects";
  }
}
