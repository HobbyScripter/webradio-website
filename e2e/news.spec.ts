import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

/**
 * End-to-end: admin news editor, image upload, preview, scheduling, public
 * pages and access to drafts.
 *
 * Runs against your own database (`DATABASE_URL`) and your own storage
 * configuration. Start the app with the test database before running:
 *
 *   DATABASE_URL=postgresql://.../webradio_e2e_test \
 *   NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=... \
 *   STORAGE_ENDPOINT=... STORAGE_ACCESS_KEY=... STORAGE_SECRET_KEY=... \
 *   STORAGE_BUCKET=... npm run dev
 *
 * The administrator is created once through the bootstrap CLI (the same path an
 * operator uses). A second run finds the account already there and only logs in.
 */

const RUN = `${Date.now().toString(36)}`;
const ADMIN_EMAIL = process.env['E2E_ADMIN_EMAIL'] ?? 'e2e-admin@webradio.test';
const ADMIN_PASSWORD = process.env['E2E_ADMIN_PASSWORD'] ?? 'E2eAdminPassword2026!';

const TITLE = `E2E Artikel ${RUN}`;
const SCHEDULED_SLUG = `e2e-news-${RUN}`;
const DRAFT_SLUG = `e2e-draft-${RUN}`;
const DRAFT_TITLE = `E2E Entwurf ${RUN}`;

const COVER_ALT = 'Titelbild E2E';
const COVER_CAPTION = 'Bildunterschrift E2E';

let admin: Page;
let inlineMediaId = '';
const coverUrls: string[] = [];

function plain<T extends Record<string, string | undefined>>(env: T): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

/** Next whole minute in German local time, as `datetime-local` expects it. */
function nextMinuteLocal(): string {
  const target = Temporal.Now.zonedDateTimeISO('Europe/Berlin')
    .add({ minutes: 1 })
    .with({ second: 0, millisecond: 0, microsecond: 0, nanosecond: 0 });
  return target.toPlainDateTime().toString({ smallestUnit: 'minute' });
}

async function jpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 1200, height: 675, channels: 3, background: { r: 60, g: 30, b: 90 } },
  })
    .jpeg({ quality: 88 })
    .withMetadata()
    .toBuffer();
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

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
    // An administrator already exists: that is the expected second run.
  }

  const context = await browser.newContext();
  admin = await context.newPage();

  await admin.goto('/auth/login');

  // The submit button stays disabled until React has hydrated the page; a
  // click before that is dropped. Wait for it, then retry once if the first
  // click lands in the gap between hydration and the handler being attached.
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

test('shows the admin news panel', async () => {
  await admin.goto('/de/admin/news');
  await expect(admin.getByRole('heading', { name: 'News-Verwaltung' })).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Neuer Artikel' })).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Bilder' })).toBeVisible();
});

test('creates a scheduled article with a cover and an inline image', async () => {
  await admin.goto('/de/admin/news/create');
  await admin.fill('#title', TITLE);
  await admin.fill('#slug', SCHEDULED_SLUG);
  await admin.fill('#summary', 'Zusammenfassung des E2E-Artikels.');

  const image = await jpeg();

  const coverUpload = admin.waitForResponse(
    (response) =>
      response.url().includes('/api/admin/news/media') && response.request().method() === 'POST',
  );
  await admin.locator('input[type="file"]').first().setInputFiles({
    name: 'titelbild.jpg',
    mimeType: 'image/jpeg',
    buffer: image,
  });
  const coverResponse = await coverUpload;
  expect(coverResponse.status()).toBe(201);
  const coverPayload = (await coverResponse.json()) as { media: { url: string; mimeType: string } };
  expect(coverPayload.media.mimeType).toBe('image/webp');
  coverUrls.push(coverPayload.media.url);

  await expect(admin.getByText('Austauschen')).toBeVisible();
  await admin.fill('#coverImageAlt', COVER_ALT);
  await admin.fill('#coverImageCaption', COVER_CAPTION);

  // Body text first, then insert the inline image at the cursor.
  await admin.fill('#content', 'Einleitung des E2E-Artikels.');
  await admin.click('#content');
  await admin.keyboard.press('Control+End');

  const inlineUpload = admin.waitForResponse(
    (response) =>
      response.url().includes('/api/admin/news/media') && response.request().method() === 'POST',
  );
  await admin.locator('input[type="file"]').nth(1).setInputFiles({
    name: 'inline.jpg',
    mimeType: 'image/jpeg',
    buffer: image,
  });
  expect((await inlineUpload).status()).toBe(201);

  await expect(admin.locator('#content')).toHaveValue(/!\[[^\]]*\]\(media:[0-9a-zA-Z-]+\)/);

  // The snippet carries the id the public page must resolve to an image.
  const source = await admin.locator('#content').inputValue();
  inlineMediaId = /\(media:([0-9a-zA-Z-]+)\)/.exec(source)?.[1] ?? '';
  expect(inlineMediaId).not.toBe('');

  await admin.click('#content');
  await admin.keyboard.press('Control+End');
  await admin.keyboard.type('\n\nSchlussabsatz des E2E-Artikels.');

  await admin.click('button[type="submit"]');

  await admin.waitForURL(new RegExp(`/admin/news/${SCHEDULED_SLUG}/edit`));
  await expect(admin.getByRole('status')).toContainText('Artikel als Entwurf gespeichert.');
  await expect(admin.getByText('Entwurf', { exact: true }).first()).toBeVisible();

  // New articles start as drafts: submit, approve, then plan the publication.
  await admin.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
  await expect(admin.getByRole('status')).toContainText('Artikel zur Prüfung eingereicht.');
  await admin.getByRole('button', { name: 'Freigeben' }).click();
  await expect(admin.getByRole('status')).toContainText('Artikel freigegeben.');
  await admin.fill('#schedule-at', nextMinuteLocal());
  await admin.getByRole('button', { name: 'Termin speichern' }).click();
  await expect(admin.getByRole('status')).toContainText('Veröffentlichung ist geplant.');
  await expect(admin.getByText('Geplant', { exact: true }).first()).toBeVisible();
});

test('previews the article before it is public', async () => {
  await admin.goto(`/de/admin/news/${SCHEDULED_SLUG}/preview`);
  await expect(admin.getByText(/Vorschau · Geplant · nicht öffentlich/)).toBeVisible();
  await expect(admin.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(admin.getByAltText(COVER_ALT)).toBeVisible();
  await expect(admin.locator(`img[src*="${inlineMediaId}"]`).first()).toBeVisible();
});

test('keeps the article and its images private before the scheduled time', async ({ request }) => {
  const detail = await request.get(`/de/news/${SCHEDULED_SLUG}`);
  expect(detail.status()).toBe(404);

  const cover = await request.get(coverUrls[0]!);
  expect(cover.status()).toBe(404);
});

test('makes the article public at the scheduled time, without a cron run', async ({ request }) => {
  await expect
    .poll(
      async () => (await request.get(`/de/news/${SCHEDULED_SLUG}`)).status(),
      { timeout: 150_000, intervals: [2_000, 3_000, 5_000] },
    )
    .toBe(200);

  await admin.goto(`/de/news/${SCHEDULED_SLUG}`);
  await expect(admin.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(admin.getByAltText(COVER_ALT)).toBeVisible();
  await expect(admin.locator(`img[src*="${inlineMediaId}"]`).first()).toBeVisible();
  await expect(admin.getByText(COVER_CAPTION)).toBeVisible();
  await expect(admin.getByText('Schlussabsatz des E2E-Artikels.')).toBeVisible();

  // The image is public now and stays cached for a year.
  const cover = await request.get(coverUrls[0]!);
  expect(cover.status()).toBe(200);
  expect(cover.headers()['content-type']).toBe('image/webp');
});

test('lists the article with its cover on the public news page', async () => {
  await admin.goto('/de/news');
  const card = admin.locator('a', { hasText: TITLE }).first();
  await expect(card).toBeVisible();
  await expect(admin.getByAltText(COVER_ALT).first()).toBeVisible();
});

test('keeps a draft out of the public site and only reachable in the admin panel', async ({
  request,
}) => {
  await admin.goto('/de/admin/news/create');
  await admin.fill('#title', DRAFT_TITLE);
  await admin.fill('#slug', DRAFT_SLUG);
  await admin.fill('#content', 'Dieser Entwurf darf nicht öffentlich erscheinen.');
  await admin.click('button[type="submit"]');
  await admin.waitForURL(new RegExp(`/admin/news/${DRAFT_SLUG}/edit`));

  expect((await request.get(`/de/news/${DRAFT_SLUG}`)).status()).toBe(404);

  await admin.goto(`/de/admin/news/${DRAFT_SLUG}/preview`);
  await expect(admin.getByRole('heading', { level: 1, name: DRAFT_TITLE })).toBeVisible();
});

test('publishes the scheduled article on demand and archives it again', async ({ request }) => {
  await admin.goto(`/de/admin/news/${SCHEDULED_SLUG}/edit`);

  // The article is already visible, but its stored status is still SCHEDULED
  // until the schedule job runs. Archiving is only allowed from PUBLISHED, so
  // publish it explicitly first.
  await admin.getByRole('button', { name: 'Jetzt veröffentlichen' }).first().click();
  await expect(admin.getByRole('status')).toContainText('Artikel ist jetzt veröffentlicht.');

  await admin.getByRole('button', { name: 'Archivieren' }).first().click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Archivieren' }).click();

  await expect(admin.getByRole('status')).toContainText('Artikel archiviert.');
  expect((await request.get(`/de/news/${SCHEDULED_SLUG}`)).status()).toBe(404);
});
