import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import cfg from '../../src/data/privado.json' with { type: 'json' };
import { asOwner, mockSupabase, reply } from './helpers/owner';
import { AUTH_KEY } from '../../src/scripts/owner/session';

test('the private page shows only a Google sign-in and stays out of search', async ({ page }) => {
  await page.goto('/agricultura/');
  await expect(page.getByRole('button', { name: 'Entrar con Google' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const sitemap = await (await page.request.get('/sitemap-0.xml')).text();
  expect(sitemap).not.toContain('agricultura');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([]);
});

test('without a return path a signed-in visit asks for the panel, and a 403 forgets the device', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('card:owner:2', '1'));
  await asOwner(page);
  await page.route(`${cfg.url}/functions/v1/panel`, (route) =>
    route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.goto('/agricultura/');
  await expect(page.locator('[data-estado]')).toHaveText('Esa cuenta no tiene acceso.');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('card:owner:2'))).toBeNull();
});

test('a rate limited refresh on the door does not forget the device', async ({ page }) => {
  await page.addInitScript(
    ([key]) => {
      localStorage.setItem('card:owner:2', '1');
      localStorage.setItem(
        key,
        JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 1, user: { id: 'u' } }),
      );
    },
    [AUTH_KEY],
  );
  await mockSupabase(page);
  await page.route(`${cfg.url}/auth/v1/token**`, (route) =>
    reply(route, { code: 429, error_code: 'over_request_rate_limit' }, 429),
  );
  await page.goto('/agricultura/');
  await expect(page.getByRole('button', { name: 'Entrar con Google' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('card:owner:2'))).toBe('1');
});
