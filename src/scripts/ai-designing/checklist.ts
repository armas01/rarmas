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

/** Letters that are not an accented form of a plain one. */
const SPELLED: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ħ: 'h',
  ı: 'i',
};

/** The same shape the database accepts: a-z, 0-9 and dashes, at most 40. */
export const projectId = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ßæœøłđðþħı]/g, (letter) => SPELLED[letter])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '');

/** The id itself, or with "-2", "-3"… when another project has it, still within 40 characters. */
export function freeId(id: string, taken: readonly string[]): string {
  let free = id;
  for (let n = 2; taken.includes(free); n++)
    free = `${id.slice(0, 40 - `-${n}`.length).replace(/-+$/, '')}-${n}`;
  return free;
}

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
  let version = 0;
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
    version++;
    report(result);
  };

  return {
    get value() {
      return value;
    },
    get busy() {
      return busy;
    },
    /** Moves on with every write and its end: an older read must not overwrite the value. */
    get version() {
      return version;
    },
    set(next: T, done: typeof report) {
      value = next;
      version++;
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
  const filters = root.querySelector<HTMLElement>('[data-toolbar] .filters')!;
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
  // First in the scrolling row, so it is in sight on a phone without a line of its own.
  filters.prepend(onlyPending);

  // --- Entries -------------------------------------------------------------------------------
  let project = '';
  let projects: Project[] = [];
  const savers = new Map<string, ReturnType<typeof createSaver<Row>>>();
  // Note text the database has not confirmed, and the notes being written, both by project/entry.
  const drafts = new Map<string, string>();
  const sending = new Set<string>();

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
      return { id, title, group, node, radios, noteButton, note, box, save, cancel, editor };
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
    labelNote(entry);
  };

  const keyOf = (entry: Entry) => `${project}/${entry.id}`;
  const labelNote = (entry: Entry) => {
    const key = keyOf(entry);
    const draft = drafts.get(key);
    const { nota } = saverFor(project, entry.id).value;
    // Text equal to the saved note has nothing left to save, unless it is still on its way.
    const unsaved = entry.editor.hidden && draft !== undefined && (sending.has(key) || draft.trim() !== nota);
    entry.noteButton.textContent = unsaved ? 'Unsaved note' : nota ? 'Edit note' : 'Add note';
  };

  const closeEditor = (entry: Entry, focus = false) => {
    entry.editor.hidden = true;
    entry.noteButton.setAttribute('aria-expanded', 'false');
    labelNote(entry);
    if (focus) entry.noteButton.focus();
  };

  const openEditor = (entry: Entry) => {
    entry.box.value = drafts.get(keyOf(entry)) ?? saverFor(project, entry.id).value.nota;
    entry.editor.hidden = false;
    entry.noteButton.setAttribute('aria-expanded', 'true');
    labelNote(entry);
  };

  const change = (entry: Entry, patch: Partial<Row>) => {
    const pid = project;
    const key = keyOf(entry);
    const name = projects.find((p) => p.id === pid)?.nombre ?? pid;
    const saver = saverFor(pid, entry.id);
    // The last change reports for all of them, so what was pending is read here, not remembered.
    saver.set({ ...saver.value, ...patch }, (result) => {
      if (gone) return;
      const draft = drafts.get(key)?.trim();
      const wrote = sending.delete(key);
      const lost = wrote && draft !== undefined && draft !== saver.value.nota;
      if (wrote && draft === saver.value.nota) drafts.delete(key);
      if (result === 'saved') announce('Saved');
      else {
        const rest = lost ? 'Your text is still here.' : 'The change was undone.';
        announce(`Not saved: ${entry.title} (${name}). ${rest}`, true);
      }
      if (project !== pid) return;
      paint(entry);
      summarise();
      if (result === 'failed') {
        if (lost) openEditor(entry);
        applyFilter();
      }
      // The note got there, even if a status queued behind it did not.
      if (wrote && !drafts.has(key)) closeEditor(entry, entry.editor.contains(document.activeElement));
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
      openEditor(entry);
      entry.box.focus();
    });
    entry.box.addEventListener('input', () => {
      const saver = saverFor(project, entry.id);
      // Typed back to what is saved: there is nothing left to keep.
      if (!saver.busy && entry.box.value === saver.value.nota) drafts.delete(keyOf(entry));
      else drafts.set(keyOf(entry), entry.box.value);
    });
    entry.save.addEventListener('click', () => {
      const nota = entry.box.value.trim();
      entry.box.value = nota;
      const saver = saverFor(project, entry.id);
      if (nota === saver.value.nota) {
        // Already on its way, the draft stays until the database has it.
        if (!saver.busy) drafts.delete(keyOf(entry));
        return closeEditor(entry, true);
      }
      drafts.set(keyOf(entry), nota);
      sending.add(keyOf(entry));
      change(entry, { nota });
    });
    entry.cancel.addEventListener('click', () => {
      drafts.delete(keyOf(entry));
      closeEditor(entry, true);
    });
    // Escape only puts the editor away: the text is still there on the next open.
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

  // Whether the project list has arrived: from then on the picker is never taken away, so focus
  // stays put and a project that fails to load can be left.
  let listed = false;
  const setState = (next: 'loading' | 'ready' | 'error' | 'empty') => {
    panel.dataset.state = root.dataset.ck = next;
    if (next === 'loading') panel.setAttribute('aria-busy', 'true');
    else panel.removeAttribute('aria-busy');
    const usable = next === 'ready';
    picker.disabled = !listed || !projects.length;
    addOpen.disabled = !listed;
    // With nothing loaded there is nothing to filter by: let every entry back.
    if (next === 'error' || next === 'empty') setPending(false);
    onlyPending.disabled = !usable;
    for (const entry of entries) {
      entry.radios.forEach(({ input }) => (input.disabled = !usable));
      entry.noteButton.disabled = !usable;
    }
  };

  let latest = 0;
  const loadChecks = async (pid: string) => {
    const mine = ++latest;
    // Editors close without losing their drafts, which are filed under the project being left.
    entries.forEach((e) => closeEditor(e));
    project = pid;
    picker.value = pid;
    setState('loading');
    total.textContent = 'Loading…';
    entries.forEach((e) => {
      e.radios.forEach(({ input }) => (input.checked = false));
      e.note.hidden = true;
      delete e.node.dataset.estado;
    });
    const before = new Map(entries.map((e) => [e.id, saverFor(pid, e.id).version]));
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
      // A write still on its way, or finished since this read began, knows better than it.
      if (!saver.busy && saver.version === before.get(entry.id))
        saver.reset({ estado: row?.estado ?? 'todo', nota: row?.nota ?? '' });
      paint(entry);
      if (drafts.has(keyOf(entry))) openEditor(entry);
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
    listed = true;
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
  panel.tabIndex = -1;
  retry.addEventListener('click', async () => {
    // Retry hides while it works: hold the focus nearby, then hand it on.
    (listed ? picker : panel).focus();
    await (listed && project ? loadChecks(project) : load());
    if (gone || ![panel, picker, document.body].includes(document.activeElement as HTMLElement)) return;
    (panel.dataset.state === 'error' ? retry : picker.disabled ? addOpen : picker).focus();
  });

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
  // Moves on whenever the form is put away, so an insert still in flight knows it was dismissed.
  let formRound = 0;
  let adding = false;
  const setAdding = (on: boolean) => {
    adding = on;
    // Not `disabled`: that would drop the focus of whoever pressed it.
    addSubmit.setAttribute('aria-disabled', String(on));
    addSubmit.textContent = on ? 'Adding…' : 'Add';
  };
  const showForm = (show: boolean) => {
    form.hidden = !show;
    addOpen.setAttribute('aria-expanded', String(show));
    fieldError(null, '');
    if (show) return nameInput.focus();
    formRound++;
    setAdding(false);
    form.reset();
  };
  addOpen.addEventListener('click', () => showForm(!!form.hidden));
  addCancel.addEventListener('click', () => {
    showForm(false);
    addOpen.focus();
  });
  const duplicate = 'A project with that name already exists.';
  const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (adding) return;
    const nombre = nameInput.value.trim();
    const url = linkInput.value.trim();
    const base = projectId(nombre);
    if (!nombre) return fieldError(nameInput, 'Give the project a name.');
    if (!base) return fieldError(nameInput, 'Use at least one letter or number in the name.');
    if (projects.some((p) => sameName(p.nombre, nombre))) return fieldError(nameInput, duplicate);
    if (url && !projectUrlOk(url))
      return fieldError(linkInput, 'Use a link that starts with https://, or a path like /demo/.');
    fieldError(null, '');
    const id = freeId(
      base,
      projects.map((p) => p.id),
    );
    const round = formRound;
    setAdding(true);
    const { error } = await sb
      .from('sitio_proyectos')
      .insert({ id, nombre, url: url || null })
      .abortSignal(AbortSignal.timeout(TIMEOUT));
    if (gone) return;
    const dismissed = round !== formRound;
    if (!dismissed) setAdding(false);
    if (error) {
      const taken = error.code === '23505';
      if (dismissed) return announce(`Couldn't add ${nombre}. Try again.`, true);
      return taken
        ? fieldError(nameInput, duplicate)
        : fieldError(null, "Couldn't add the project. Try again.");
    }
    projects.push({ id, nombre });
    listProjects();
    announce('Project added');
    // Cancelled while in flight: it exists, but the reader stays where they were.
    if (dismissed) {
      if (project) picker.value = project;
      // The first project of all: there is nowhere else to be.
      else await loadChecks(id);
      return;
    }
    const inForm = form.contains(document.activeElement) || document.activeElement === document.body;
    showForm(false);
    if (inForm) addOpen.focus();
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
    drafts.clear();
    projects = [];
    slot.replaceChildren();
    onlyPending.remove();
    entries.forEach((e) => e.node.remove());
    delete root.dataset.ck;
    style.remove();
  };
}
