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
  // The URL parser forgives these, so they are refused before it sees them.
  if (!url || /[\\\s\p{Cc}]/u.test(url)) return null;
  try {
    const { username, password } = new URL(url, location.origin);
    if (username || password) return null;
  } catch {
    return null;
  }
  return url.startsWith('https://') ? url : safeReturnPath(url);
}

/** The mark on whatever visitors cannot open. */
function privateMark(): HTMLParagraphElement {
  const mark = el('p', 'badge', 'Private');
  mark.lang = 'en';
  return mark;
}

/** `lang` is for a label that is not in the page's language; the name comes from the database. */
function link(href: string, label: string, name: string, lang?: string): HTMLAnchorElement {
  const external = href.startsWith('https:');
  const a = el('a', 'go');
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noreferrer';
  }
  const arrow = el('span', 'arrow', external ? '↗' : '→');
  arrow.setAttribute('aria-hidden', 'true');
  const text = el('span', '', label);
  if (lang) text.lang = lang;
  // The space keeps the accessible name two words.
  a.append(text, ' ', el('span', 'visually-hidden', name), arrow);
  return a;
}

function card(p: Project, frame: DocumentFragment): HTMLLIElement {
  const href = safeHref(p.url);
  const li = el('li', href ? 'project linked' : 'project');
  li.dataset.project = p.id;
  li.setAttribute('data-owner-card', '');
  // The frame's label is English; the words it shows are in the page's language.
  const photo = frame.querySelector<HTMLElement>('.placeholder');
  if (photo) {
    photo.setAttribute('aria-label', `${p.nombre} photo coming soon`);
    photo.lang = 'en';
    photo.querySelectorAll('span').forEach((s) => (s.lang = document.documentElement.lang));
  }

  const tags = el('div', 'tags');
  tags.append(privateMark());
  if (p.estado) tags.append(el('p', 'status', p.estado));
  const info = el('div', 'info');
  info.append(tags, el('h3', '', p.nombre));
  if (p.resumen) info.append(el('p', 'summary', p.resumen));
  if (href) info.append(link(href, href.startsWith('https:') ? 'Visit' : 'Open', p.nombre, 'en'));
  li.append(frame, info);
  return li;
}

export async function showPrivate(sb: SupabaseClient): Promise<void> {
  const section = document.getElementById('projects');
  const list = section?.querySelector('ul');
  const slot = section?.querySelector<HTMLTemplateElement>('[data-project-slot]');
  const note = section?.querySelector('[data-projects-note]');
  if (!list || !slot || !note) return;

  const undo: (() => void)[] = [];
  let denied = false;
  onVerdict((v) => {
    if (v !== 'denied') return;
    denied = true;
    undo.splice(0).forEach((u) => u());
  });
  if (denied) return;

  list.querySelectorAll<HTMLElement>('[data-owner-href]').forEach((badge) => {
    const host = badge.closest('li')!;
    const { ownerHref = '', ownerLabel = '' } = badge.dataset;
    const open = link(ownerHref, ownerLabel, host.querySelector('h3')!.textContent!);
    badge.replaceWith(open);
    host.classList.add('linked');
    const status = host.querySelector('.status')!;
    const tags = el('div', 'tags');
    status.replaceWith(tags);
    tags.append(privateMark(), status);
    undo.push(() => {
      open.replaceWith(badge);
      tags.replaceWith(status);
      host.classList.remove('linked');
    });
  });

  undo.push(() => (note.textContent = ''));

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
