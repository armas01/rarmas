// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const PAGE = `<section id="projects"><ul><li class="project" data-project="agricultura">
<div class="info"><p class="status">In progress</p><h3>Agricultura</h3>
<p class="private" data-owner-href="/agricultura/" data-owner-label="Open">Private</p></div></li></ul>
<p role="status" lang="en" data-projects-note></p>
<template data-project-slot><figure class="slot"><div class="placeholder"><span>Photo coming soon</span></div></figure></template>
</section>`;
const ROWS = [{ id: 'alpha', nombre: 'Alpha', url: null, resumen: null, estado: null }];

function database() {
  let answer!: (v: unknown) => void;
  const pending = new Promise((r) => (answer = r));
  const from = vi.fn(() => ({ select: () => ({ order: () => pending }) }));
  return { from, answer, sb: { from } as unknown as SupabaseClient };
}

describe('a denied verdict leaves nothing owner-only', () => {
  let announce: typeof import('../../src/scripts/owner/session').announce;
  let showPrivate: typeof import('../../src/scripts/projects-owner').showPrivate;
  let before: string;

  beforeEach(async () => {
    vi.resetModules();
    ({ announce } = await import('../../src/scripts/owner/session'));
    ({ showPrivate } = await import('../../src/scripts/projects-owner'));
    document.body.innerHTML = PAGE;
    before = document.body.innerHTML;
  });

  test('when it arrived before the script loaded', async () => {
    const db = database();
    announce('denied');
    db.answer({ data: ROWS, error: null });
    await showPrivate(db.sb);
    expect(db.from).not.toHaveBeenCalled();
    expect(document.body.innerHTML).toBe(before);
  });

  test('when it arrives during the query', async () => {
    const db = database();
    const work = showPrivate(db.sb);
    announce('denied');
    db.answer({ data: ROWS, error: null });
    await work;
    expect(document.body.innerHTML).toBe(before);
  });

  test('when it arrives after the cards rendered', async () => {
    const db = database();
    db.answer({ data: ROWS, error: null });
    await showPrivate(db.sb);
    expect(document.querySelectorAll('li')).toHaveLength(2);
    announce('denied');
    expect(document.body.innerHTML).toBe(before);
  });
});
