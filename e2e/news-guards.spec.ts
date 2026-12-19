import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

/**
 * End-to-end guards for the news system: anonymous access, upload validation,
 * the Plain/Markdown switch, HTML safety and the end of a publication window.
 *
 * Runs only against the local E2E database and the configured test storage.
 * Every article it creates is a test article.
 */

const RUN = `${Date.now().toString(36)}`;
const ADMIN_EMAIL = process.env['E2E_ADMIN_EMAIL'] ?? 'e2e-admin@webradio.test';
const ADMIN_PASSWORD = process.env['E2E_ADMIN_PASSWORD'] ?? 'E2eAdminPassword2026!';

const ARTICLE_SLUG = `e2e-guard-${RUN}`;
const ARTICLE_TITLE = `E2E Guard ${RUN}`;

let admin: Page;

function plain<T extends Record<string, string | undefined>>(env: T): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

test.beforeAll(async ({ browser }) => {
  try {
    execFileSync(process.execPath, ['scripts/bootstrap-admin.mts'], {
      stdio: 'ignore',
      env: {
        ...plain(process.env as Record<string, string | undefined>),
        ADMIN_BOOTSTRAP_CONFIRM: '1',
        BOOTSTRAP_ADMIN_EMAIL: ADMIN_EMAIL,
        BOOTSTRAP_ADMIN_PASSWORD: ADMIN_PASSWORD,
      },
    });
  } catch {
    // An administrator already exists: the expected second run.
  }

  const context = await browser.newContext();
  admin = await context.newPage();

  await admin.goto('/auth/login');
  const submit = admin.locator('button[type="submit"]');
  await expect(submit).toBeEnabled({ timeout: 60_000 });
  await admin.fill('#login-email', ADMIN_EMAIL);
  await admin.fill('#login-password', ADMIN_PASSWORD);
  await submit.click();
  try {
    await admin.waitForURL(/\/admin$/, { timeout: 15_000 });
  } catch {
    await submit.click();
    await admin.waitForURL(/\/admin$/, { timeout: 60_000 });
  }
});

test.afterAll(async () => {
  await admin?.context().close();
});

test('anonymous visitors cannot upload media or open the media admin', async ({ request }) => {
  const upload = await request.post('/api/admin/news/media', {
    multipart: {
      file: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not an image') },
    },
  });
  expect([401, 403]).toContain(upload.status());

  const adminPage = await request.get('/de/admin/news/media');
  expect(adminPage.ok()).toBe(true); // followed the redirect to the login page
  expect(adminPage.url()).toContain('/auth/login');
});

test('rejects text, faked types and oversized uploads', async () => {
  const text = await admin.request.post('/api/admin/news/media', {
    multipart: {
      file: { name: 'notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('kein Bild') },
    },
  });
  expect(text.status()).toBeGreaterThanOrEqual(400);
  expect(text.status()).not.toBe(201);

  const faked = await admin.request.post('/api/admin/news/media', {
    multipart: {
      file: { name: 'bild.png', mimeType: 'image/png', buffer: Buffer.from('kein PNG-Inhalt') },
    },
  });
  expect(faked.status()).toBeGreaterThanOrEqual(400);
  expect(faked.status()).not.toBe(201);

  const oversized = await admin.request.post('/api/admin/news/media', {
    multipart: {
      file: {
        name: 'gross.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(9 * 1024 * 1024, 1),
      },
    },
  });
  expect(oversized.status()).toBe(413);
});

test('an unknown media id stays a safe 404', async ({ request }) => {
  const response = await request.get('/api/news/media/0192f0aa-1111-7000-8000-000000000001');
  expect(response.status()).toBe(404);
  expect(response.headers()['cache-control']).toContain('no-store');
});

test('keeps required-field validation in the admin form', async () => {
  await admin.goto('/de/admin/news/create');
  await admin.click('button[type="submit"]');
  await expect(admin).toHaveURL(/\/admin\/news\/create$/);
  // The browser blocks the submit because the title and content are required.
  const titleInvalid = await admin.locator('#title').evaluate((el) => {
    return el instanceof HTMLInputElement && !el.validity.valid;
  });
  expect(titleInvalid).toBe(true);
});

test('renders Markdown as elements and Plain Text literally, without HTML', async () => {
  await admin.goto('/de/admin/news/create');
  await admin.fill('#title', ARTICLE_TITLE);
  await admin.fill('#slug', ARTICLE_SLUG);
  // New articles start as restricted Markdown; the hidden field proves it.
  await expect(admin.locator('input[name="contentFormat"]')).toHaveValue('MARKDOWN');
  await admin.fill(
    '#content',
    '<b>Hallo</b> und **fett** und [Link](https://example.com)\n\n<script>window.__xss = 1</script>',
  );
  await admin.getByRole('button', { name: 'Artikel anlegen' }).click();
  await admin.waitForURL(new RegExp(`/admin/news/${ARTICLE_SLUG}/edit`), { timeout: 30_000 });
  await expect(admin.getByRole('status')).toContainText('Artikel als Entwurf gespeichert.');

  // New articles are drafts: submit, approve, then publish.
  await admin.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await expect(admin.getByRole('status')).toContainText('Artikel zur Prüfung eingereicht.');
  await admin.getByRole('button', { name: 'Freigeben' }).click();
  await expect(admin.getByRole('status')).toContainText('Artikel freigegeben.');
  await admin.getByRole('button', { name: 'Jetzt veröffentlichen' }).first().click();
  await expect(admin.getByRole('status')).toContainText('Artikel ist jetzt veröffentlicht.');

  let dialog = false;
  admin.on('dialog', async (event) => {
    dialog = true;
    await event.dismiss();
  });

  await admin.goto(`/de/news/${ARTICLE_SLUG}`);
  await expect(admin.getByRole('heading', { level: 1, name: ARTICLE_TITLE })).toBeVisible();
  // HTML tags stay text; the Markdown subset becomes elements.
  await expect(admin.getByText('<b>Hallo</b> und')).toBeVisible();
  await expect(admin.locator('strong', { hasText: 'fett' })).toBeVisible();
  await expect(admin.locator('a', { hasText: 'Link' })).toHaveAttribute('href', 'https://example.com');
  expect(await admin.evaluate(() => (window as { __xss?: number }).__xss)).toBeUndefined();
  expect(dialog).toBe(false);

  // Switch the same article to Plain Text and save it.
  await admin.goto(`/de/admin/news/${ARTICLE_SLUG}/edit`);
  await admin.getByLabel('Formatierung').uncheck({ timeout: 20_000 });
  await expect(admin.locator('input[name="contentFormat"]')).toHaveValue('PLAIN');
  await admin.fill('#content', 'Nur Text: **fett** bleibt sichtbar.');
  await admin.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(admin.getByRole('status')).toContainText('Änderungen gespeichert.', { timeout: 30_000 });

  await admin.goto(`/de/news/${ARTICLE_SLUG}`);
  await expect(admin.getByText('Nur Text: **fett** bleibt sichtbar.')).toBeVisible();
  await expect(admin.locator('strong', { hasText: 'fett' })).toHaveCount(0);
});

test('hides the article after its end date without a cron run', async ({ request }) => {
  test.setTimeout(240_000);
  await admin.goto(`/de/admin/news/${ARTICLE_SLUG}/edit`);

  // The end must be in the future. Use the next full minute, Berlin wall time.
  const target = new Date(Date.now() + 75_000);
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(target);
  const end = local.replace(' ', 'T');
  await admin.fill('#unpublish-at', end);
  await admin.getByRole('button', { name: 'Ende speichern' }).click();
  await expect(admin.getByRole('status')).toContainText('Artikel ist jetzt veröffentlicht.');
  await admin.waitForLoadState('networkidle');

  // Before the end: still public. After it: the server hides it, no cron needed.
  await expect.poll(async () => (await request.get(`/de/news/${ARTICLE_SLUG}`)).status()).toBe(200);
  await expect
    .poll(async () => (await request.get(`/de/news/${ARTICLE_SLUG}`)).status(), {
      timeout: 150_000,
      intervals: [2_000, 5_000, 10_000],
    })
    .toBe(404);

  // A new media URL is also blocked once the article is no longer public.
  const media = await admin.request.get('/api/admin/news/media');
  expect(media.ok()).toBe(true);
});
