// The owner's CV. It lives in private storage, never in the site's files, and opens with a link
// that lasts a minute. Part of owner mode, so visitors never download this.
import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'sitio-privado';
export const FILE = 'cv.pdf';
const MAX = 5 * 1024 * 1024;

export function cvButton(doc: Document, win: Window, sb: SupabaseClient): HTMLButtonElement {
  const files = () => sb.storage.from(BUCKET);
  const make = (text: string, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  const button = make('CV', () => void open());

  const picker = doc.createElement('input');
  picker.type = 'file';
  picker.accept = 'application/pdf';
  picker.hidden = true;
  picker.setAttribute('aria-label', 'Your CV, as a PDF');
  picker.addEventListener('change', () => void save(picker.files?.[0]));

  const text = doc.createElement('p');
  text.setAttribute('role', 'status');
  const choose = make('', () => picker.click());
  const close = make('Close', () => {
    note.hidden = true;
    button.focus();
  });
  const note = doc.createElement('div');
  note.className = 'owner-note';
  note.setAttribute('data-owner-note', '');
  note.lang = 'en';
  note.hidden = true;
  note.append(text, choose, close, picker);

  /** What happened, and the button for what can be done about it. */
  const say = (words: string, action = '') => {
    if (!note.isConnected) button.parentElement?.after(note);
    note.hidden = false;
    text.textContent = words;
    choose.textContent = action;
    choose.hidden = !action;
  };

  async function open() {
    // Opened within the click: after waiting for the answer, phones would block the tab.
    const tab = win.open('', '_blank');
    if (tab) tab.opener = null;
    button.disabled = true;
    const { data, error } = await files()
      .createSignedUrl(FILE, 60)
      .catch((e: Error) => ({ data: null, error: e }));
    button.disabled = false;
    if (data) {
      say('Your CV is open in a new tab.', 'Replace it');
      if (tab) tab.location.replace(data.signedUrl);
      else win.location.assign(data.signedUrl);
      return;
    }
    tab?.close();
    if (/not.?found/i.test(error?.message ?? ''))
      say('Your CV isn’t here yet. Choose the PDF once; only you can open it.', 'Choose PDF');
    else say('Couldn’t open your CV. Check the connection and try again.');
  }

  async function save(file?: File) {
    picker.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' || file.size > MAX) {
      say('That has to be a PDF under 5 MB.', 'Choose PDF');
      return;
    }
    choose.disabled = true;
    say('Saving…');
    const { error } = await files()
      .upload(FILE, file, { upsert: true, contentType: 'application/pdf', cacheControl: '0' })
      .catch((e: Error) => ({ error: e }));
    choose.disabled = false;
    if (error) say('That didn’t save. Try again.', 'Choose PDF');
    else say('Saved. Press CV to open it; only you can.');
  }

  return button;
}
