/**
 * Restricted content format for news articles.
 *
 * Why not HTML: the public site must never execute stored content. This module
 * produces a small typed tree, and `NewsContent` renders it as React elements,
 * so React escapes every text node and there is no `dangerouslySetInnerHTML`
 * anywhere in the read path.
 *
 * Why Markdown instead of free-form blocks: the existing articles are plain
 * text with line breaks, and the editor keeps a text area. A parser for a fixed
 * subset gives the same authoring surface while adding headings, lists, quotes,
 * emphasis and images at a chosen line. Every unsupported construct stays
 * literal text — nothing is dropped silently.
 *
 * Images are limited to `media:<id>` references to rows the server validated.
 * An external URL is never loaded as an image, so the upload pipeline can not be
 * bypassed. An unknown id is rendered as nothing (never as a broken external
 * link).
 *
 * `PLAIN` articles are untouched: the caller renders `content` as text with hard
 * line breaks, exactly like before this feature existed.
 */

export type NewsContentFormat = 'PLAIN' | 'MARKDOWN';

export type NewsInline =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: NewsInline[] }
  | { type: 'em'; children: NewsInline[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; children: NewsInline[] };

export type NewsBlock =
  | { type: 'paragraph'; children: NewsInline[] }
  | { type: 'heading'; level: 2 | 3; children: NewsInline[] }
  | { type: 'list'; ordered: boolean; items: NewsInline[][] }
  | { type: 'quote'; children: NewsInline[] }
  | { type: 'image'; mediaId: string; alt: string; caption: string | null };

/** Maximum bytes the editor may submit; enforced by the API as well. */
export const MAX_NEWS_CONTENT_BYTES = 120_000;

/** Media ids are UUIDs; the character set is fixed and short. */
export const MEDIA_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

const IMAGE_LINE = /^!\[([^\]]{0,300})\]\(media:([A-Za-z0-9-]{8,64})(?:\s+"([^"]{0,300})")?\)$/;
const HEADING_LINE = /^(#{2,3})\s+(.+)$/;
const UNORDERED_ITEM = /^[-*]\s+(.+)$/;
const ORDERED_ITEM = /^\d{1,3}[.)]\s+(.+)$/;
const QUOTE_LINE = /^>\s?(.*)$/;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Inline formatting. Deliberately simple and non-recursive for bold/em: the
 * first match wins and the inner text is parsed for code and links only, so a
 * pathological input can not cause deep recursion.
 */
export function parseInline(input: string): NewsInline[] {
  const nodes: NewsInline[] = [];
  let index = 0;
  let buffer = '';

  const flush = () => {
    if (buffer !== '') {
      nodes.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (index < input.length) {
    const rest = input.slice(index);

    // Inline code has the highest priority: nothing inside is interpreted.
    if (rest.startsWith('`')) {
      const end = rest.indexOf('`', 1);
      if (end > 1) {
        flush();
        nodes.push({ type: 'code', value: rest.slice(1, end) });
        index += end + 1;
        continue;
      }
    }

    if (rest.startsWith('**')) {
      const end = rest.indexOf('**', 2);
      if (end > 2) {
        flush();
        nodes.push({ type: 'strong', children: parseInline(rest.slice(2, end)) });
        index += end + 2;
        continue;
      }
    }

    if (rest.startsWith('*') && !rest.startsWith('**')) {
      const end = rest.indexOf('*', 1);
      if (end > 1) {
        flush();
        nodes.push({ type: 'em', children: parseInline(rest.slice(1, end)) });
        index += end + 1;
        continue;
      }
    }

    if (rest.startsWith('_') && !rest.startsWith('__')) {
      const end = rest.indexOf('_', 1);
      if (end > 1) {
        flush();
        nodes.push({ type: 'em', children: parseInline(rest.slice(1, end)) });
        index += end + 1;
        continue;
      }
    }

    if (rest.startsWith('[')) {
      const labelEnd = rest.indexOf('](');
      if (labelEnd > 0) {
        const urlEnd = rest.indexOf(')', labelEnd + 2);
        if (urlEnd > labelEnd) {
          const label = rest.slice(1, labelEnd);
          const href = rest.slice(labelEnd + 2, urlEnd).trim();
          // Only absolute HTTP(S) links; anything else stays literal text.
          if (label !== '' && isHttpUrl(href)) {
            flush();
            nodes.push({
              type: 'link',
              href,
              children: parseInline(label),
            });
            index += urlEnd + 1;
            continue;
          }
        }
      }
    }

    buffer += input[index];
    index += 1;
  }

  flush();
  return nodes;
}

function parseImageLine(line: string): NewsBlock | null {
  const match = IMAGE_LINE.exec(line.trim());
  if (!match) {
    return null;
  }
  const [, alt = '', mediaId = '', caption] = match;
  if (!MEDIA_ID_PATTERN.test(mediaId)) {
    return null;
  }
  return { type: 'image', mediaId, alt: alt.trim(), caption: caption?.trim() || null };
}

/**
 * Split the source into blocks. Blank lines separate blocks; a single newline
 * inside a block stays a line break (rendered with `whitespace-pre-line`), so a
 * text written like before the change keeps its exact shape in Markdown too.
 */
export function parseNewsContent(source: string): NewsBlock[] {
  const normalized = source.replace(/\r\n?/g, '\n');
  const chunks = normalized.split(/\n{2,}/);
  const blocks: NewsBlock[] = [];

  for (const chunk of chunks) {
    const lines = chunk.split('\n');
    const trimmedLines = lines.map((line) => line.trim());
    const nonEmpty = trimmedLines.filter((line) => line !== '');
    if (nonEmpty.length === 0) {
      continue;
    }

    // A block that is only an image line.
    if (nonEmpty.length === 1) {
      const image = parseImageLine(nonEmpty[0]!);
      if (image) {
        blocks.push(image);
        continue;
      }
    }

    const heading = HEADING_LINE.exec(nonEmpty[0]!);
    if (heading && nonEmpty.length === 1) {
      blocks.push({
        type: 'heading',
        level: heading[1]!.length === 2 ? 2 : 3,
        children: parseInline(heading[2]!.trim()),
      });
      continue;
    }

    if (nonEmpty.every((line) => QUOTE_LINE.test(line))) {
      blocks.push({
        type: 'quote',
        children: parseInline(nonEmpty.map((line) => QUOTE_LINE.exec(line)![1]!.trim()).join('\n')),
      });
      continue;
    }

    if (nonEmpty.every((line) => UNORDERED_ITEM.test(line))) {
      blocks.push({
        type: 'list',
        ordered: false,
        items: nonEmpty.map((line) => parseInline(UNORDERED_ITEM.exec(line)![1]!.trim())),
      });
      continue;
    }

    if (nonEmpty.every((line) => ORDERED_ITEM.test(line))) {
      blocks.push({
        type: 'list',
        ordered: true,
        items: nonEmpty.map((line) => parseInline(ORDERED_ITEM.exec(line)![1]!.trim())),
      });
      continue;
    }

    blocks.push({ type: 'paragraph', children: parseInline(lines.join('\n')) });
  }

  return blocks;
}

/**
 * Every media id referenced by the body, in order. Used by the service layer to
 * (a) verify that each referenced image exists and belongs to the news library
 * and (b) refuse deleting an image that a stored article still uses.
 */
export function extractMediaIds(blocks: readonly NewsBlock[]): string[] {
  const ids: string[] = [];
  for (const block of blocks) {
    if (block.type === 'image') {
      ids.push(block.mediaId);
    }
  }
  return ids;
}

export function extractMediaIdsFromSource(source: string): string[] {
  return extractMediaIds(parseNewsContent(source));
}

/**
 * Inline images are referenced by id inside the body, so the public page needs
 * the media rows before rendering. This returns only the ids that the article
 * actually uses, deduplicated.
 */
export function uniqueMediaIds(source: string): string[] {
  return [...new Set(extractMediaIdsFromSource(source))];
}

/**
 * Character budget for the plain-text preview (summary generation, admin list).
 * Formatting markers are stripped, images contribute their alt text.
 */
export function contentToPlainText(source: string): string {
  const blocks = parseNewsContent(source);
  const renderInline = (nodes: readonly NewsInline[]): string =>
    nodes
      .map((node) => {
        switch (node.type) {
          case 'text':
            return node.value;
          case 'code':
            return node.value;
          case 'strong':
          case 'em':
            return renderInline(node.children);
          case 'link':
            return renderInline(node.children);
        }
      })
      .join('');

  return blocks
    .map((block) => {
      switch (block.type) {
        case 'paragraph':
        case 'heading':
          return renderInline(block.children);
        case 'quote':
          return renderInline(block.children);
        case 'list':
          return block.items.map((item) => renderInline(item)).join(' ');
        case 'image':
          return block.alt;
      }
    })
    .filter((line) => line.trim() !== '')
    .join('\n\n');
}
