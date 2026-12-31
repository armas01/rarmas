// The owner's private checklist. Loaded only once the database has confirmed the owner, so none of
// this (nor its data) ever reaches a visitor. Text from the database only goes in with textContent.
import type { SupabaseClient } from '@supabase/supabase-js';
import { progress, type CheckState, type Library } from './library';
import css from './checklist.css?inline';

const REMEMBER = 'ai-designing:project';
const FIRST = 'rarmas';
const TIMEOUT = 10_000;
const GROUPS = [
  ['safety', 'Safety'],
  ['hacks', 'Hack validation'],
  ['domains', 'Domains'],
  ['must', 'Must-do'],
] as const;
const STATES: [CheckState, string][] = [
  ['todo', 'To do'],
  ['done', 'Done'],
  ['na', 'N/A'],
];

interface Project {
  id: string;
  nombre: string;
}
interface Row {
  estado: CheckState;
  nota: string;
}

/** The same shape the database accepts: a-z, 0-9 and dashes, at most 40. */
export const projectId = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '');

export const projectUrlOk = (url: string): boolean =>
  url.length <= 300 && /^(https:\/\/\S+|\/(?!\/)[a-z0-9/_-]*)$/.test(url);

/**
 * Keeps one stored value in step with what was last chosen: one write at a time, so the database
 * cannot apply two of them backwards, and back to the last confirmed value if the newest one fails.
 */
export function createSaver<T>(initial: T, write: (value: T) => PromiseLike<boolean>) {
  let confirmed = initial;
  let value = initial;
  let busy = false;
  let report: (result: 'saved' | 'failed') => void = () => {};

  const run = async () => {
    busy = true;
    let result: 'saved' | 'failed' = 'saved';
    while (value !== confirmed) {
      const sending = value;
      let ok = false;
      try {
        ok = await write(sending);
      } catch {
        /* no connection, or it took too long */
      }
      if (ok) confirmed = sending;
      else if (value === sending) {
        value = confirmed;
        result = 'failed';
      }
    }
    busy = false;
    report(result);
  };

  return {
    get value() {
      return value;
    },
    get busy() {
      return busy;
    },
    set(next: T, done: typeof report) {
      value = next;
      report = done;
      if (!busy) void run();
    },
    reset(next: T) {
      confirmed = value = next;
    },
  };
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Node[]
): HTMLElementTagNameMap[K] => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const button = (text: string, className = 'ck-button') =>
  el('button', { type: 'button', textContent: text, className });
const meter = (label: string) => {
  const bar = el('div', { className: 'ck-meter' }, el('span'));
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', label);
  bar.setAttribute('aria-valuemin', '0');
  return bar;
};
const fill = (bar: HTMLElement, done: number, total: number) => {
  bar.setAttribute('aria-valuemax', String(total));
  bar.setAttribute('aria-valuenow', String(done));
  (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${total ? done / total : 0})`;
};
/** Wraps new content so the page makes room for it instead of jumping. */
const room = (content: HTMLElement, className: string) =>
  el('div', { className: `ck-room ${className}` }, content);

export function mountChecklist(root: HTMLElement, sb: SupabaseClient, library: Library): () => void {
  const slot = root.querySelector<HTMLElement>('[data-checklist]')!;
  const search = root.querySelector<HTMLElement>('[data-toolbar] .search')!;
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]')!;
  const style = el('style', { textContent: css });
  document.head.append(style);
  let gone = false;

  // --- Panel ---------------------------------------------------------------------------------
  const picker = el('select', { id: 'ck-project' });
  const addOpen = button('Add project');
  addOpen.setAttribute('aria-expanded', 'false');
  const total = el('p', { className: 'ck-total' });
  total.dataset.ckProgress = '';
  const bar = meter('All checklists');
  const perGroup = GROUPS.map(([id, name]) => {
    const count = el('span');
    const groupBar = meter(name);
    const item = el('li', {}, el('b', { textContent: name }), count, groupBar);
    item.dataset.ckGroup = id;
    return { id, item, count, bar: groupBar };
  });

  const nameInput = el('input', { id: 'ck-name', maxLength: 80, autocomplete: 'off' });
  const linkInput = el('input', {
    id: 'ck-link',
    maxLength: 300,
    autocomplete: 'off',
    inputMode: 'url',
    placeholder: 'https://',
  });
  const formError = el('p', { id: 'ck-form-error', className: 'ck-error' });
  formError.dataset.ckFormError = '';
  formError.setAttribute('role', 'alert');
  const addSubmit = el('button', { type: 'submit', textContent: 'Add', className: 'ck-button' });
  const addCancel = button('Cancel');
  const form = el(
    'form',
    { className: 'ck-form', hidden: true, noValidate: true },
    el('label', { htmlFor: 'ck-name', textContent: 'Name' }),
    nameInput,
    el('label', { htmlFor: 'ck-link', textContent: 'Link (optional)' }),
    linkInput,
    formError,
    el('div', { className: 'ck-actions' }, addSubmit, addCancel),
  );

  const retry = button('Retry');
  const failed = el(
    'div',
    { className: 'ck-failed' },
    el('p', { textContent: "Couldn't load your checklist." }),
    retry,
  );
  failed.setAttribute('role', 'alert');

  const panel = el(
    'section',
    { className: 'ck-panel', lang: 'en' },
    el(
      'div',
      { className: 'ck-head' },
      el('label', { htmlFor: 'ck-project', textContent: 'Project' }),
      picker,
      addOpen,
    ),
    form,
    failed,
    el('div', { className: 'ck-summary' }, total, bar, el('ul', {}, ...perGroup.map((g) => g.item))),
  );
  panel.dataset.ckPanel = '';
  panel.setAttribute('aria-label', 'Project checklist');

  const say = el('p', { className: 'ck-say', lang: 'en' });
  say.dataset.ckSay = '';
  say.setAttribute('role', 'status');
  slot.append(room(panel, 'ck-room-panel'), say);
  let sayTimer = 0;
  const announce = (text: string, bad = false) => {
    window.clearTimeout(sayTimer);
    say.textContent = text;
    say.classList.toggle('bad', bad);
    sayTimer = window.setTimeout(() => (say.textContent = ''), bad ? 7000 : 3000);
  };

  const onlyPending = button('Only pending', 'ck-pending');
  onlyPending.setAttribute('aria-pressed', 'false');
  onlyPending.lang = 'en';
  search.append(onlyPending);

  // --- Entries -------------------------------------------------------------------------------
  let project = '';
  let projects: Project[] = [];
  const savers = new Map<string, ReturnType<typeof createSaver<Row>>>();

  const saverFor = (pid: string, item: string) => {
    const key = `${pid}/${item}`;
    let saver = savers.get(key);
    if (!saver) {
      saver = createSaver<Row>({ estado: 'todo', nota: '' }, async (row) => {
        if (gone) return false;
        const { error } = await sb
          .from('sitio_checks')
          .upsert(
            { proyecto: pid, item, ...row, actualizado: new Date().toISOString() },
            { onConflict: 'proyecto,item' },
          )
          .abortSignal(AbortSignal.timeout(TIMEOUT));
        return !error;
      });
      savers.set(key, saver);
    }
    return saver;
  };

  const entries = GROUPS.flatMap(([group]) =>
    Array.from(root.querySelectorAll<HTMLElement>(`[data-section="${group}"] [data-item]`)).map((li) => {
      const id = li.dataset.item!;
      const title = li.querySelector('h3')!.textContent ?? '';
      const radios = STATES.map(([value, label]) => {
        const input = el('input', { type: 'radio', name: `ck-${id}`, value, disabled: true });
        return {
          input,
          label: el('label', { className: 'ck-choice' }, input, el('span', { textContent: label })),
        };
      });
      const noteButton = button('Add note');
      noteButton.disabled = true;
      noteButton.setAttribute('aria-expanded', 'false');
      const note = el('p', { className: 'ck-note', hidden: true });
      const box = el('textarea', { id: `ck-note-${id}`, maxLength: 500, rows: 3 });
      const save = button('Save note');
      const cancel = button('Cancel');
      const editor = el(
        'div',
        { className: 'ck-editor', hidden: true },
        el('label', { htmlFor: box.id, textContent: 'Note', className: 'visually-hidden' }),
        box,
        el('div', { className: 'ck-actions' }, save, cancel),
      );
      const inner = el(
        'div',
        { className: 'ck-inner' },
        el(
          'fieldset',
          {},
          el('legend', { textContent: `Status: ${title}`, className: 'visually-hidden' }),
          el('div', { className: 'ck-choices' }, ...radios.map((r) => r.label)),
        ),
        noteButton,
        note,
        editor,
      );
      const node = room(inner, 'ck');
      node.lang = 'en';
      li.append(node);
      return { id, group, node, radios, noteButton, note, box, save, cancel, editor };
    }),
  );
  type Entry = (typeof entries)[number];
  const byId = new Map(entries.map((e) => [e.id, e]));

  const state = (id: string) => savers.get(`${project}/${id}`)?.value.estado ?? 'todo';

  const summarise = () => {
    const checks = Object.fromEntries(entries.map((e) => [e.id, state(e.id)]));
    const all = progress(entries, checks);
    total.textContent = `${all.done} of ${all.total} done`;
    fill(bar, all.done, all.total);
    for (const g of perGroup) {
      const mine = progress(
        entries.filter((e) => e.group === g.id),
        checks,
      );
      g.count.textContent = `${mine.done} of ${mine.total}`;
      fill(g.bar, mine.done, mine.total);
    }
  };

  const paint = (entry: Entry) => {
    const { estado, nota } = saverFor(project, entry.id).value;
    entry.node.dataset.estado = estado;
    entry.radios.forEach(({ input }) => (input.checked = input.value === estado));
    entry.note.textContent = nota;
    entry.note.hidden = !nota;
    entry.noteButton.textContent = nota ? 'Edit note' : 'Add note';
  };

  const closeEditor = (entry: Entry, focus = false) => {
    entry.editor.hidden = true;
    entry.noteButton.setAttribute('aria-expanded', 'false');
    if (focus) entry.noteButton.focus();
  };

  const change = (entry: Entry, patch: Partial<Row>, isNote = false) => {
    const pid = project;
    const saver = saverFor(pid, entry.id);
    saver.set({ ...saver.value, ...patch }, (result) => {
      if (gone) return;
      if (result === 'saved') announce('Saved');
      else
        announce(isNote ? 'Not saved. Your text is still here.' : 'Not saved. The change was undone.', true);
      if (project !== pid) return;
      paint(entry);
      summarise();
      // Only close on the text that was saved: anything typed since stays open.
      if (result === 'saved' && isNote && entry.box.value === saver.value.nota)
        closeEditor(entry, entry.editor.contains(document.activeElement));
    });
    paint(entry);
    summarise();
  };

  for (const entry of entries) {
    entry.radios.forEach(({ input }) =>
      input.addEventListener('change', () => change(entry, { estado: input.value as CheckState })),
    );
    entry.noteButton.addEventListener('click', () => {
      if (!entry.editor.hidden) return closeEditor(entry);
      entry.box.value = saverFor(project, entry.id).value.nota;
      entry.editor.hidden = false;
      entry.noteButton.setAttribute('aria-expanded', 'true');
      entry.box.focus();
    });
    entry.save.addEventListener('click', () => {
      const nota = entry.box.value.trim();
      entry.box.value = nota;
      if (nota === saverFor(project, entry.id).value.nota) return closeEditor(entry, true);
      change(entry, { nota }, true);
    });
    entry.cancel.addEventListener('click', () => closeEditor(entry, true));
    entry.editor.addEventListener('keydown', (e) => e.key === 'Escape' && closeEditor(entry, true));
  }

  // --- Loading -------------------------------------------------------------------------------
  const applyFilter = () =>
    library.only(
      onlyPending.getAttribute('aria-pressed') === 'true'
        ? (id) => byId.has(id) && state(id) === 'todo'
        : null,
    );
  const setPending = (on: boolean) => {
    onlyPending.setAttribute('aria-pressed', String(on));
    applyFilter();
  };

  const setState = (next: 'loading' | 'ready' | 'error' | 'empty') => {
    panel.dataset.state = root.dataset.ck = next;
    if (next === 'loading') panel.setAttribute('aria-busy', 'true');
    else panel.removeAttribute('aria-busy');
    const usable = next === 'ready';
    picker.disabled = !usable;
    addOpen.disabled = next === 'loading' || next === 'error';
    onlyPending.disabled = !usable;
    for (const entry of entries) {
      entry.radios.forEach(({ input }) => (input.disabled = !usable));
      entry.noteButton.disabled = !usable;
    }
  };

  let latest = 0;
  const loadChecks = async (pid: string) => {
    const mine = ++latest;
    project = pid;
    picker.value = pid;
    setState('loading');
    total.textContent = 'Loading…';
    entries.forEach((e) => {
      closeEditor(e);
      e.radios.forEach(({ input }) => (input.checked = false));
      e.note.hidden = true;
      delete e.node.dataset.estado;
    });
    const { data, error } = await sb
      .from('sitio_checks')
      .select('item,estado,nota')
      .eq('proyecto', pid)
      .abortSignal(AbortSignal.timeout(TIMEOUT));
    if (gone || mine !== latest) return;
    if (error) return setState('error');
    const rows = new Map((data as (Row & { item: string })[]).map((r) => [r.item, r]));
    for (const entry of entries) {
      const saver = saverFor(pid, entry.id);
      const row = rows.get(entry.id);
      // A write still on its way knows better than this answer.
      if (!saver.busy) saver.reset({ estado: row?.estado ?? 'todo', nota: row?.nota ?? '' });
      paint(entry);
    }
    setState('ready');
    summarise();
    applyFilter();
  };

  const listProjects = () => {
    projects.sort(
      (a, b) => Number(b.id === FIRST) - Number(a.id === FIRST) || a.nombre.localeCompare(b.nombre),
    );
    picker.replaceChildren(...projects.map((p) => el('option', { value: p.id, textContent: p.nombre })));
  };

  const remember = (pid: string) => {
    try {
      localStorage.setItem(REMEMBER, pid);
    } catch {
      /* private mode: just not remembered */
    }
  };
  const remembered = () => {
    try {
      return localStorage.getItem(REMEMBER);
    } catch {
      return null;
    }
  };

  const load = async () => {
    setState('loading');
    total.textContent = 'Loading…';
    const { data, error } = await sb
      .from('sitio_proyectos')
      .select('id,nombre')
      .abortSignal(AbortSignal.timeout(TIMEOUT));
    if (gone) return;
    if (error) return setState('error');
    projects = data as Project[];
    listProjects();
    if (!projects.length) {
      setState('empty');
      total.textContent = 'No projects yet. Add one to start.';
      return;
    }
    const last = remembered();
    await loadChecks(projects.some((p) => p.id === last) ? last! : projects[0].id);
  };

  // --- Panel events --------------------------------------------------------------------------
  picker.addEventListener('change', () => {
    remember(picker.value);
    void loadChecks(picker.value);
  });
  retry.addEventListener('click', () => void load());

  const fieldError = (input: HTMLInputElement | null, text: string) => {
    formError.textContent = text;
    for (const field of [nameInput, linkInput]) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
    input?.setAttribute('aria-invalid', 'true');
    input?.setAttribute('aria-describedby', formError.id);
    input?.focus();
  };
  const showForm = (show: boolean) => {
    form.hidden = !show;
    addOpen.setAttribute('aria-expanded', String(show));
    fieldError(null, '');
    if (show) nameInput.focus();
    else form.reset();
  };
  addOpen.addEventListener('click', () => showForm(!!form.hidden));
  addCancel.addEventListener('click', () => {
    showForm(false);
    addOpen.focus();
  });
  const duplicate = 'A project with that name already exists.';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = nameInput.value.trim();
    const url = linkInput.value.trim();
    const id = projectId(nombre);
    if (!nombre) return fieldError(nameInput, 'Give the project a name.');
    if (!id) return fieldError(nameInput, 'Use at least one letter or number in the name.');
    if (projects.some((p) => p.id === id)) return fieldError(nameInput, duplicate);
    if (url && !projectUrlOk(url))
      return fieldError(linkInput, 'Use a link that starts with https://, or a path like /demo/.');
    fieldError(null, '');
    addSubmit.disabled = true;
    addSubmit.textContent = 'Adding…';
    const { error } = await sb
      .from('sitio_proyectos')
      .insert({ id, nombre, url: url || null })
      .abortSignal(AbortSignal.timeout(TIMEOUT));
    if (gone) return;
    addSubmit.disabled = false;
    addSubmit.textContent = 'Add';
    if (error)
      return error.code === '23505'
        ? fieldError(nameInput, duplicate)
        : fieldError(null, "Couldn't add the project. Try again.");
    projects.push({ id, nombre });
    listProjects();
    showForm(false);
    addOpen.focus();
    announce('Project added');
    remember(id);
    await loadChecks(id);
  });

  const onPending = () => setPending(onlyPending.getAttribute('aria-pressed') !== 'true');
  const onClear = () => setPending(false);
  onlyPending.addEventListener('click', onPending);
  clear.addEventListener('click', onClear);

  void load();

  return () => {
    gone = true;
    window.clearTimeout(sayTimer);
    clear.removeEventListener('click', onClear);
    library.only(null);
    savers.clear();
    projects = [];
    slot.replaceChildren();
    onlyPending.remove();
    entries.forEach((e) => e.node.remove());
    delete root.dataset.ck;
    style.remove();
  };
}
