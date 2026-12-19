'use client';

import { useRef, useState } from 'react';
import Link from '@/i18n/navigation';
import Image from 'next/image';
import { CheckIcon, ImageIcon, PlusIcon, TrashIcon } from '@/components/ui/icons';

/**
 * Admin news editor.
 *
 * Uploads go to `POST /api/admin/news/media`, which authenticates the session,
 * validates the bytes and returns the stored media row. The form itself only
 * carries ids: the browser never chooses a storage path, a MIME type or a
 * publication timestamp in UTC — the server derives all of them.
 */

export type EditorMedia = {
  id: string;
  url: string;
  fileName: string;
  width: number;
  height: number;
  altText: string | null;
  caption: string | null;
};

export type NewsFormInitial = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  contentFormat: 'PLAIN' | 'MARKDOWN';
  coverMediaId: string | null;
  coverUrl: string | null;
  coverImageAlt: string | null;
  coverImageCaption: string | null;
  coverAlignment: 'WIDE' | 'SQUARE' | 'PORTRAIT' | 'FULL';
  scheduledPublishLocal: string;
  unpublishLocal: string;
  categoryId: string | null;
  authorId: string | null;
  isFeatured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
};

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const inputClass =
  'w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-2.5 text-white placeholder:text-zinc-500 transition-colors focus:border-transparent focus:ring-2 focus:ring-rose-400 focus:outline-none';
const labelClass = 'mb-1.5 block text-sm font-medium text-zinc-300';
const helpClass = 'mt-1 text-xs text-zinc-500';

export default function NewsForm({
  action,
  mode,
  initial,
  mediaLibrary: initialLibrary,
  categories,
  authors,
  cancelHref,
  error,
}: {
  action: (formData: FormData) => void | Promise<void>;
  mode: 'create' | 'edit';
  initial?: NewsFormInitial;
  mediaLibrary: EditorMedia[];
  categories: { id: string; name: string; isActive: boolean }[];
  authors: { id: string; label: string }[];
  cancelHref: string;
  error?: string | null;
}) {
  const [content, setContent] = useState(initial?.content ?? '');
  // A legacy article keeps its plain-text rendering until the editor opts in.
  const [format, setFormat] = useState<'PLAIN' | 'MARKDOWN'>(
    initial?.contentFormat ?? 'MARKDOWN',
  );
  const [coverId, setCoverId] = useState<string | null>(initial?.coverMediaId ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(initial?.coverUrl ?? null);
  const [coverAlt, setCoverAlt] = useState(initial?.coverImageAlt ?? '');
  const [coverCaption, setCoverCaption] = useState(initial?.coverImageCaption ?? '');
  const [library, setLibrary] = useState<EditorMedia[]>(initialLibrary);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  async function uploadFile(file: File): Promise<EditorMedia | null> {
    setUploadError(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Die Datei ist zu groß. Erlaubt sind höchstens 8 MB.');
      return null;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.set('file', file);
      const response = await fetch('/api/admin/news/media', {
        method: 'POST',
        body,
        credentials: 'same-origin',
      });
      const payload = (await response.json().catch(() => null)) as
        | { media?: EditorMedia; message?: string }
        | null;

      if (!response.ok || !payload?.media) {
        setUploadError(payload?.message ?? 'Der Upload ist fehlgeschlagen.');
        return null;
      }

      setLibrary((current) => [payload.media!, ...current]);
      return payload.media;
    } catch {
      setUploadError('Der Upload ist fehlgeschlagen. Bitte prüfe die Verbindung.');
      return null;
    } finally {
      setUploading(false);
    }
  }

  async function onCoverSelected(file: File | null) {
    if (!file) return;
    const media = await uploadFile(file);
    if (!media) return;
    setCoverId(media.id);
    setCoverUrl(media.url);
    if (!coverAlt && media.altText) {
      setCoverAlt(media.altText);
    }
  }

  function insertImage(media: EditorMedia) {
    const alt = media.altText ?? '';
    const caption = media.caption ?? '';
    const snippet = caption
      ? `![${alt}](media:${media.id} "${caption}")`
      : `![${alt}](media:${media.id})`;

    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((current) => `${current}\n\n${snippet}\n\n`);
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? start;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const separator = before.endsWith('\n\n') || before === '' ? '' : '\n\n';
    const next = `${before}${separator}${snippet}\n\n${after.replace(/^\n+/, '')}`;
    setContent(next);

    requestAnimationFrame(() => {
      const position = before.length + separator.length + snippet.length + 2;
      textarea.focus();
      textarea.setSelectionRange(position, position);
    });
  }

  return (
    <form action={action} className="mt-6 space-y-8">
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="contentFormat" value={format} />
      <input type="hidden" name="coverImageId" value={coverId ?? ''} />

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </p>
      ) : null}

      {/* ---------------------------------------------------------------- */}
      <section aria-labelledby="news-general-heading" className="space-y-5">
        <h2 id="news-general-heading" className="text-lg font-semibold text-white">
          Allgemein
        </h2>

        <div>
          <label htmlFor="title" className={labelClass}>
            Titel <span className="text-rose-400">*</span>
          </label>
          <input
            id="title"
            name="title"
            required
            maxLength={200}
            defaultValue={initial?.title}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="slug" className={labelClass}>
            Slug <span className="text-rose-400">*</span>
          </label>
          <input
            id="slug"
            name="slug"
            required
            maxLength={64}
            pattern="^[a-z0-9\-]+$"
            title="Nur Kleinbuchstaben, Zahlen und Bindestriche"
            defaultValue={initial?.slug}
            className={`${inputClass} font-mono`}
          />
          <p className={helpClass}>Bestimmt die öffentliche URL /news/&lt;slug&gt;.</p>
        </div>

        <div>
          <label htmlFor="summary" className={labelClass}>
            Zusammenfassung
          </label>
          <textarea
            id="summary"
            name="summary"
            rows={2}
            maxLength={500}
            defaultValue={initial?.summary ?? ''}
            className={`${inputClass} resize-none`}
          />
          <p className={helpClass}>Wird in der Übersicht und als Vorschautext verwendet.</p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section
        aria-labelledby="news-meta-heading"
        className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
      >
        <div>
          <h2 id="news-meta-heading" className="text-lg font-semibold text-white">
            Zuordnung, Hervorhebung und SEO
          </h2>
          <p className={helpClass}>
            Kategorien werden unter „Kategorien verwalten“ gepflegt. SEO-Angaben sind optional und
            übersetzbar; ohne Angabe werden Titel und Zusammenfassung verwendet.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="categoryId" className={labelClass}>
              Kategorie
            </label>
            <select
              id="categoryId"
              name="categoryId"
              defaultValue={initial?.categoryId ?? ''}
              className={inputClass}
            >
              <option value="">Keine Kategorie</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.isActive ? '' : ' (deaktiviert)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="authorId" className={labelClass}>
              Autorin / Autor
            </label>
            <select
              id="authorId"
              name="authorId"
              defaultValue={initial?.authorId ?? ''}
              className={inputClass}
            >
              <option value="">Nicht zugeordnet</option>
              {authors.map((author) => (
                <option key={author.id} value={author.id}>
                  {author.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-zinc-200">
          <input
            type="checkbox"
            name="isFeatured"
            defaultChecked={initial?.isFeatured ?? false}
            className="mt-0.5 h-4 w-4 accent-rose-500"
          />
          <span>
            Hervorgehobene Nachricht
            <span className="mt-0.5 block text-xs text-zinc-500">
              Erscheint in der öffentlichen Übersicht vor den übrigen Artikeln.
            </span>
          </span>
        </label>

        <div>
          <label htmlFor="seoTitle" className={labelClass}>
            SEO-Titel
          </label>
          <input
            id="seoTitle"
            name="seoTitle"
            maxLength={200}
            defaultValue={initial?.seoTitle ?? ''}
            className={inputClass}
            placeholder="Optional, empfohlen bis etwa 60–70 Zeichen"
          />
        </div>
        <div>
          <label htmlFor="seoDescription" className={labelClass}>
            SEO-Beschreibung
          </label>
          <textarea
            id="seoDescription"
            name="seoDescription"
            rows={2}
            maxLength={500}
            defaultValue={initial?.seoDescription ?? ''}
            className={`${inputClass} resize-none`}
            placeholder="Optional, empfohlen bis etwa 150–160 Zeichen"
          />
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      <section
        aria-labelledby="news-media-heading"
        className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
      >
        <div>
          <h2 id="news-media-heading" className="text-lg font-semibold text-white">
            Medien
          </h2>
          <p className={helpClass}>
            JPEG, PNG oder WebP, höchstens 8 MB. Bilder werden beim Upload neu
            kodiert; Metadaten werden entfernt.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
          <div>
            <span className={labelClass}>Titelbild</span>
            <div className="relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-xl border border-dashed border-zinc-700 bg-black/30">
              {coverUrl ? (
                <Image
                  src={coverUrl}
                  alt=""
                  fill
                  sizes="14rem"
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <ImageIcon className="h-8 w-8 text-zinc-600" />
              )}
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    void onCoverSelected(event.target.files?.[0] ?? null);
                    event.target.value = '';
                  }}
                />
                {coverId ? 'Austauschen' : 'Hochladen'}
              </label>
              {coverId ? (
                <button
                  type="button"
                  onClick={() => {
                    setCoverId(null);
                    setCoverUrl(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
                >
                  <TrashIcon className="h-3.5 w-3.5" /> Entfernen
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="coverImageAlt" className={labelClass}>
                Alternativtext {coverId ? <span className="text-rose-400">*</span> : null}
              </label>
              <input
                id="coverImageAlt"
                name="coverImageAlt"
                maxLength={300}
                value={coverAlt}
                onChange={(event) => setCoverAlt(event.target.value)}
                className={inputClass}
                placeholder="Beschreibt das Bild für Screenreader"
              />
            </div>

            <div>
              <label htmlFor="coverImageCaption" className={labelClass}>
                Bildunterschrift
              </label>
              <input
                id="coverImageCaption"
                name="coverImageCaption"
                maxLength={300}
                value={coverCaption}
                onChange={(event) => setCoverCaption(event.target.value)}
                className={inputClass}
                placeholder="Optional, erscheint unter dem Titelbild"
              />
            </div>

            <div>
              <label htmlFor="coverAlignment" className={labelClass}>
                Darstellung
              </label>
              <select
                id="coverAlignment"
                name="coverAlignment"
                defaultValue={initial?.coverAlignment ?? 'WIDE'}
                className={inputClass}
              >
                <option value="WIDE">Breit (16:9)</option>
                <option value="SQUARE">Quadrat</option>
                <option value="PORTRAIT">Hochformat</option>
                <option value="FULL">Panorama</option>
              </select>
            </div>
          </div>
        </div>

        {uploadError ? (
          <p role="alert" className="text-sm text-rose-300">
            {uploadError}
          </p>
        ) : null}
        {uploading ? <p className="text-xs text-zinc-400">Bild wird hochgeladen…</p> : null}
      </section>

      {/* ---------------------------------------------------------------- */}
      <section aria-labelledby="news-content-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="news-content-heading" className="text-lg font-semibold text-white">
              Inhalt
            </h2>
            <p className={helpClass}>
              Absätze durch eine Leerzeile trennen. Unterstützt: ## Überschrift, - Liste,
              &gt; Zitat, **fett**, *kursiv*, `Code` und [Link](https://…).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200">
              <input
                type="checkbox"
                checked={format === 'MARKDOWN'}
                onChange={(event) => setFormat(event.target.checked ? 'MARKDOWN' : 'PLAIN')}
                className="h-3.5 w-3.5 accent-rose-500"
              />
              Formatierung
            </label>
            {format === 'MARKDOWN' ? (
              <>
                <button
                  type="button"
                  onClick={() => setPickerOpen((open) => !open)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  <ImageIcon className="h-3.5 w-3.5" /> Bild einfügen
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      event.target.value = '';
                      if (!file) return;
                      void uploadFile(file).then((media) => {
                        if (!media) return;
                        insertImage(media);
                      });
                    }}
                  />
                  <PlusIcon className="h-3.5 w-3.5" /> Neues Bild
                </label>
              </>
            ) : null}
          </div>
        </div>

        {pickerOpen ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            {library.length === 0 ? (
              <p className="px-1 py-2 text-xs text-zinc-500">
                Noch keine Bilder vorhanden. Lade eines über „Neues Bild“ hoch.
              </p>
            ) : (
              <ul className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4">
                {library.map((media) => (
                  <li key={media.id}>
                    <button
                      type="button"
                      onClick={() => insertImage(media)}
                      className="group w-full overflow-hidden rounded-lg border border-zinc-800 bg-black/30 text-left transition-colors hover:border-violet-400/60"
                    >
                      <span className="relative block aspect-[4/3] w-full">
                        <Image
                          src={media.url}
                          alt={media.altText ?? media.fileName}
                          fill
                          sizes="12rem"
                          unoptimized
                          className="object-cover"
                        />
                      </span>
                      <span className="block truncate px-2 py-1 text-[11px] text-zinc-400">
                        {media.fileName}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          id="content"
          name="content"
          required
          minLength={10}
          rows={18}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          className={`${inputClass} resize-y font-mono text-sm leading-6`}
        />
        <p className={helpClass}>
          {format === 'MARKDOWN' ? (
            <>
              Bilder werden als{' '}
              <code className="text-zinc-400">![Alt](media:ID &quot;Bildunterschrift&quot;)</code>{' '}
              an der aktuellen Cursorposition eingefügt. Externe Bild-URLs werden nicht
              geladen. HTML wird nicht ausgeführt.
            </>
          ) : (
            <>
              Reiner Text: Zeilenumbrüche bleiben erhalten, HTML und Bilder werden nicht
              ausgeführt. Aktiviere „Formatierung“, um Überschriften, Listen und Bilder zu
              verwenden.
            </>
          )}
        </p>
      </section>

      {/* ---------------------------------------------------------------- */}
      {mode === 'create' ? (
        <section
          aria-labelledby="news-publish-heading"
          className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/30 p-5"
        >
          <h2 id="news-publish-heading" className="text-lg font-semibold text-white">
            Redaktionsworkflow
          </h2>
          <p className={helpClass}>
            Neue Artikel starten immer als Entwurf. Danach: Zur Prüfung einreichen → Freigeben →
            Veröffentlichen oder planen. Zeiten für die Planung werden in deutscher Ortszeit
            (Europe/Berlin) auf der Bearbeitungsseite gesetzt.
          </p>
        </section>
      ) : null}

      <div className="flex items-center justify-between pt-2">
        <Link
          href={cancelHref}
          className="px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white"
        >
          Abbrechen
        </Link>
        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:opacity-50"
        >
          <CheckIcon className="h-4 w-4" />
          {mode === 'create' ? 'Artikel anlegen' : 'Änderungen speichern'}
        </button>
      </div>
    </form>
  );
}
