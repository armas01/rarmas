// Only the owner can call this, with the same sign-in as the private pages. The key stays here, in the project's secrets.
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { picture } from './picture.ts';
import { read } from './read.ts';

const ORIGINS = ['https://rarmas.cl', 'http://127.0.0.1:4321'];
const BIGGEST = 17_000_000; // base64 of 12 MB
const env = (k: string) => Deno.env.get(k) ?? '';

/** What the page can tell the person. Never the document, nor the service's own words. */
function reason(e: unknown): { error: string; retry: boolean; one?: boolean } {
  if (e instanceof Anthropic.AuthenticationError)
    return { error: 'The Claude API key was refused.', retry: false };
  if (e instanceof Anthropic.RateLimitError) return { error: 'Claude asked to slow down.', retry: true };
  if (e instanceof Anthropic.BadRequestError)
    return /credit|billing|spend|usage limit/i.test(e.message)
      ? { error: 'The Claude account has no credit left, or reached its spend cap.', retry: false }
      : { error: 'Claude could not take this document.', retry: false, one: true };
  if (e instanceof Anthropic.APIError) return { error: 'Claude is not answering.', retry: true };
  return { error: 'This document could not be read.', retry: true, one: true }; // `one`: the others can go on
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const headers: Record<string, string> = {
    'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST, OPTIONS',
    'cache-control': 'no-store',
    'content-type': 'application/json',
    vary: 'origin',
  };
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method !== 'POST') return say({ error: 'Not found' }, 404);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
  const asOwner = createClient(env('SUPABASE_URL'), req.headers.get('apikey') || env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: owner } = token ? await asOwner.rpc('soy_dueno') : { data: false };
  if (owner !== true) return say({ error: 'Sign in again to continue.' }, 403);

  const body = await req.json().catch(() => null);
  const pdf = body?.pdf;
  const card = body?.card;
  const named = [card?.issuer, card?.product].every((x) => typeof x === 'string' && x && x.length <= 80);
  if (!named && (typeof pdf !== 'string' || pdf.length > BIGGEST || !pdf.startsWith('JVBERi')))
    return say({ error: 'Not a PDF.' }, 400);
  const note = typeof body?.note === 'string' ? body.note.slice(0, 500) : '';
  const effort = body?.again ? 'high' : 'low';

  // A long statement takes a while. Spaces keep the connection open and are valid before JSON.
  const out = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      const beat = setInterval(() => c.enqueue(out.encode(' ')), 5000);
      let result: unknown;
      try {
        const key = env('ANTHROPIC_API_KEY');
        result = named ? await picture(card, key) : await read({ pdf, note, effort }, key);
      } catch (e) {
        console.error('read', e instanceof Anthropic.APIError ? e.status : (e as Error).name);
        result = reason(e);
      }
      clearInterval(beat);
      c.enqueue(out.encode(JSON.stringify(result)));
      c.close();
    },
  });
  return new Response(stream, { headers });
});
