// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getViteConfig } from 'astro/config';
import { createServer, type ViteDevServer } from 'vite';
import { Window } from 'happy-dom';

// The shared config knows nothing of .astro files, so this test starts Astro's own loader.
let server: ViteDevServer;
let render: (props: Record<string, unknown>, drawing: string) => Promise<string>;
beforeAll(async () => {
  const config = await getViteConfig({}, { logLevel: 'silent' })({ command: 'serve', mode: 'test' });
  server = await createServer({ ...config, configFile: false, server: { middlewareMode: true, ws: false } });
  const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
  const { default: PhotoSlot } = await server.ssrLoadModule('/src/components/ui/PhotoSlot.astro');
  const container = await experimental_AstroContainer.create();
  render = (props, drawing) => container.renderToString(PhotoSlot, { props, slots: { default: drawing } });
}, 60_000);
afterAll(() => server?.close());

const parse = async (src: string | null) => {
  const html = await render({ src, alt: 'Snow on the Andes', caption: 'Summit' }, '<svg></svg>');
  const box = new Window().document.createElement('div');
  box.innerHTML = html;
  return box;
};

describe('PhotoSlot', () => {
  it('shows the photo, with its alt and caption, once there is one', async () => {
    const slot = await parse('/photos/andes.jpg');
    const img = slot.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/photos/andes.jpg');
    expect(img.getAttribute('alt')).toBe('Snow on the Andes');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(slot.querySelector('figcaption')!.textContent).toContain('Summit');
    expect(slot.querySelector('svg')).toBeNull();
  });

  it('shows the drawing, described by the same alt, until then', async () => {
    const slot = await parse(null);
    expect(slot.querySelector('img')).toBeNull();
    const picture = slot.querySelector('[role="img"]')!;
    expect(picture.getAttribute('aria-label')).toBe('Snow on the Andes');
    expect(picture.querySelector('svg')).not.toBeNull();
  });
});
