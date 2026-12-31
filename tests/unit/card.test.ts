import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import cfg from '../../src/data/privado.json';
import { cleanEvent } from '../../src/scripts/card';
import { buildVCard } from '../../src/pages/rodo-armas.vcf';

describe('card', () => {
  it('cleans the ?met= event name', () => {
    expect(cleanEvent('BCG Case Competition')).toBe('BCG Case Competition');
    expect(cleanEvent('<img src=x onerror=alert(1)>')).toBe('img srcx onerroralert1');
    expect(cleanEvent('  Platanus   Hack  ')).toBe('Platanus Hack');
    expect(cleanEvent('Ñuñoa & Co.')).toBe('Ñuñoa & Co.');
    expect(cleanEvent('x'.repeat(80))).toHaveLength(40);
    expect(cleanEvent(null)).toBe('');
  });
  it('builds a valid vCard without a phone number', () => {
    const v = buildVCard();
    expect(v.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n')).toBe(true);
    expect(v.trimEnd().endsWith('END:VCARD')).toBe(true);
    expect(v).toContain('EMAIL;TYPE=INTERNET,PREF:rodoarmas@gmail.com');
    expect(v).toContain('instagram.com/rodo_armass');
    expect(v).not.toMatch(/^TEL/m);
  });
});

describe('share links', () => {
  it('builds personalised card links', async () => {
    const { cardLink, shareMessage } = await import('../../src/scripts/card');
    expect(cardLink('')).toBe('https://rarmas.cl/card/');
    expect(cardLink('BCG Case Competition')).toBe('https://rarmas.cl/card/?met=BCG+Case+Competition');
    expect(cardLink('Ñuñoa & Co')).toBe('https://rarmas.cl/card/?met=%C3%91u%C3%B1oa+%26+Co');
    expect(new URL(cardLink('Ñuñoa & Co')).searchParams.get('met')).toBe('Ñuñoa & Co');
    expect(shareMessage('BCG', 'Great meeting you at {event}!', 'Hi')).toBe('Great meeting you at BCG!');
    expect(shareMessage('  ', 'x {event}', 'Hi')).toBe('Hi');
  });
});

describe('audience', () => {
  it('URL flags unlock nothing: they are stripped and the old admin key is deleted', async () => {
    const { resolveOwner } = await import('../../src/scripts/card');
    for (const flag of ['?me', '?admin=s3cret', '?admin']) {
      localStorage.clear();
      localStorage.setItem('card:adminKey', 'old');
      localStorage.setItem('card:owner', '1'); // what the old ?me link left behind
      history.replaceState(null, '', `/card/${flag}&met=BCG&src=qr`);
      expect(resolveOwner(window)).toBe(false);
      expect(location.search).toBe('?met=BCG&src=qr');
      expect(localStorage.length).toBe(0);
    }
  });
  it('the flag written at sign-in opens the tools', async () => {
    const { resolveOwner } = await import('../../src/scripts/card');
    localStorage.clear();
    history.replaceState(null, '', '/card/');
    localStorage.setItem('card:owner:2', '1');
    expect(resolveOwner(window)).toBe(true);
    localStorage.clear();
  });
});

describe('owner tools that fail to load', () => {
  it('are hidden, and asked for again at the next chance', async () => {
    vi.resetModules();
    let tries = 0;
    const initOwner = vi.fn(() => () => {});
    vi.doMock('../../src/scripts/card-owner', () => {
      if (!tries++) throw new Error('no signal');
      return { initOwner };
    });
    localStorage.clear();
    localStorage.setItem('card:owner:2', '1');
    history.replaceState(null, '', '/card/');
    document.body.innerHTML = '<main data-card><button data-owner hidden></button></main>';
    const { initCard } = await import('../../src/scripts/card');
    const { announce } = await import('../../src/scripts/owner/session');
    const button = document.querySelector('button')!;
    initCard(document, window as unknown as Window & typeof globalThis);
    await vi.waitFor(() => expect(button.hidden).toBe(true));
    expect(initOwner).not.toHaveBeenCalled();
    announce('owner');
    await vi.waitFor(() => expect(initOwner).toHaveBeenCalledOnce());
    expect(button.hidden).toBe(false);
    vi.doUnmock('../../src/scripts/card-owner');
    localStorage.clear();
  });
});

describe('Save contact', () => {
  it('counts one save per press, and says so', async () => {
    vi.resetModules();
    const win = window as unknown as Window & typeof globalThis & { happyDOM: { setURL(url: string): void } };
    const back = win.location.href;
    localStorage.clear();
    win.happyDOM.setURL('https://rarmas.cl/card/?met=BCG');
    const fetch = vi.spyOn(win, 'fetch').mockImplementation(async () => new Response());
    document.body.innerHTML =
      '<main data-card><a href="/x.vcf"><span class="done">Contact ready</span></a>' +
      '<a data-say-hi></a><p data-save-status></p></main>';
    const { initCard } = await import('../../src/scripts/card');
    initCard(document, win);
    const save = document.querySelector<HTMLAnchorElement>('a[href$=".vcf"]')!;
    save.addEventListener('click', (e) => e.preventDefault()); // happy-dom would navigate
    save.click();
    const saves = fetch.mock.calls.filter(([, init]) => String(init?.body).includes('"kind":"save"'));
    expect(saves).toHaveLength(1);
    expect(save.hasAttribute('data-saved')).toBe(true);
    expect(document.querySelector('[data-say-hi]')!.hasAttribute('data-show')).toBe(true);
    expect(document.querySelector('[data-save-status]')!.textContent).toBe('Contact ready');
    fetch.mockRestore();
    win.happyDOM.setURL(back);
  });
});

describe('stats', () => {
  it('come from the signed-in client, and an error is thrown', async () => {
    const { fetchStats } = await import('../../src/scripts/card-owner');
    const stats = { totals: {}, bySource: {}, byEvent: [], byDay: [] };
    const rpc = vi.fn(async () => ({ data: stats, error: null }));
    await expect(fetchStats({ rpc } as unknown as SupabaseClient, 7)).resolves.toEqual(stats);
    expect(rpc).toHaveBeenCalledWith('card_stats', { days: 7 });
    rpc.mockResolvedValueOnce({ data: null as never, error: { message: 'no' } as never });
    await expect(fetchStats({ rpc } as unknown as SupabaseClient, 7)).rejects.toThrow();
  });
});

describe('admin and tracking', () => {
  it('counts into the login project, sending only the columns visitors may insert', async () => {
    const { track } = await import('../../src/scripts/track');
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response());
    const win = {
      location: { hostname: 'rarmas.cl' },
      navigator: { language: 'es-CL' },
      localStorage: { getItem: () => null },
      fetch,
    } as unknown as Window;
    track('view', { page: 'card', event: 'BCG', source: 'qr' }, win);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`${cfg.url}/rest/v1/card_events`);
    expect((init.headers as Record<string, string>).apikey).toBe(cfg.key);
    expect(JSON.parse(init.body as string)).toEqual({
      kind: 'view',
      page: 'card',
      event: 'BCG',
      source: 'qr',
      lang: 'es-CL',
    });
  });
  it('QR links carry src=qr', async () => {
    const { cardLink } = await import('../../src/scripts/card');
    expect(cardLink('', { qr: true })).toBe('https://rarmas.cl/card/?src=qr');
    expect(cardLink('BCG', { qr: true })).toBe('https://rarmas.cl/card/?met=BCG&src=qr');
  });
  it('never tracks off the real domain, for owners, or with Do Not Track', async () => {
    const { shouldTrack } = await import('../../src/scripts/track');
    const mk = (host: string, dnt = '0', owner = false) =>
      ({
        location: { hostname: host },
        navigator: { doNotTrack: dnt },
        localStorage: { getItem: () => (owner ? '1' : null) },
      }) as unknown as Window;
    expect(shouldTrack(mk('localhost'))).toBe(false);
    expect(shouldTrack(mk('rarmas.cl'))).toBe(true);
    expect(shouldTrack(mk('rarmas.cl', '1'))).toBe(false);
    expect(shouldTrack(mk('rarmas.cl', '0', true))).toBe(false);
    expect(shouldTrack(mk('rarmas.cl', '0', true), { owner: true })).toBe(true);
  });
});
