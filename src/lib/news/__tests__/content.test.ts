/**
 * @jest-environment node
 *
 * The restricted content parser. Two guarantees are tested here:
 *   1. an existing plain-text article keeps its exact shape,
 *   2. nothing becomes HTML or an external image.
 */
import {
  contentToPlainText,
  extractMediaIdsFromSource,
  parseInline,
  parseNewsContent,
  uniqueMediaIds,
} from '../content';

const MEDIA_ID = '0192f0aa-1111-7000-8000-000000000001';

describe('plain text compatibility', () => {
  it('keeps a single line break inside a paragraph', () => {
    const blocks = parseNewsContent('Zeile eins\nZeile zwei');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      type: 'paragraph',
      children: [{ type: 'text', value: 'Zeile eins\nZeile zwei' }],
    });
  });

  it('splits paragraphs on a blank line', () => {
    const blocks = parseNewsContent('Erster Absatz.\n\nZweiter Absatz.');
    expect(blocks).toHaveLength(2);
    expect(blocks.every((block) => block.type === 'paragraph')).toBe(true);
  });

  it('normalises CRLF line endings', () => {
    const blocks = parseNewsContent('A\r\nB\r\n\r\nC');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({
      type: 'paragraph',
      children: [{ type: 'text', value: 'A\nB' }],
    });
  });

  it('keeps text that looks like a list marker but is not one', () => {
    const blocks = parseNewsContent('Ein Satz - mit Bindestrich');
    expect(blocks[0]?.type).toBe('paragraph');
  });
});

describe('block syntax', () => {
  it('parses a level 2 and a level 3 heading', () => {
    const blocks = parseNewsContent('## Haupttitel\n\n### Untertitel');
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 2 });
    expect(blocks[1]).toMatchObject({ type: 'heading', level: 3 });
  });

  it('parses an unordered list', () => {
    const blocks = parseNewsContent('- eins\n- zwei');
    expect(blocks[0]).toMatchObject({ type: 'list', ordered: false });
    if (blocks[0]?.type === 'list') {
      expect(blocks[0].items).toHaveLength(2);
    }
  });

  it('parses an ordered list', () => {
    const blocks = parseNewsContent('1. eins\n2. zwei');
    expect(blocks[0]).toMatchObject({ type: 'list', ordered: true });
  });

  it('parses a quote', () => {
    const blocks = parseNewsContent('> Ein Zitat');
    expect(blocks[0]).toMatchObject({ type: 'quote' });
  });

  it('does not treat a heading marker in the middle of a paragraph as a heading', () => {
    const blocks = parseNewsContent('Text\n## kein Titel');
    expect(blocks[0]?.type).toBe('paragraph');
  });
});

describe('inline syntax', () => {
  it('parses bold, italic and code', () => {
    const nodes = parseInline('**fett** und *kursiv* und `code`');
    expect(nodes.map((node) => node.type)).toEqual([
      'strong',
      'text',
      'em',
      'text',
      'code',
    ]);
  });

  it('parses an https link', () => {
    const nodes = parseInline('[WebRadio](https://example.com/pfad)');
    expect(nodes[0]).toEqual({
      type: 'link',
      href: 'https://example.com/pfad',
      children: [{ type: 'text', value: 'WebRadio' }],
    });
  });

  it('does not turn a javascript: target into a link', () => {
    const nodes = parseInline('[klick](javascript:alert(1))');
    expect(nodes.some((node) => node.type === 'link')).toBe(false);
  });

  it('does not turn a relative target into a link', () => {
    const nodes = parseInline('[intern](/news)');
    expect(nodes.some((node) => node.type === 'link')).toBe(false);
  });

  it('leaves an unclosed marker as text', () => {
    const nodes = parseInline('**offen');
    expect(nodes).toEqual([{ type: 'text', value: '**offen' }]);
  });
});

describe('images', () => {
  it('parses an internal media reference with a caption', () => {
    const blocks = parseNewsContent(`![Ein Bild](media:${MEDIA_ID} "Bildunterschrift")`);
    expect(blocks).toEqual([
      {
        type: 'image',
        mediaId: MEDIA_ID,
        alt: 'Ein Bild',
        caption: 'Bildunterschrift',
      },
    ]);
  });

  it('parses an internal media reference without a caption', () => {
    const blocks = parseNewsContent(`![Alt](media:${MEDIA_ID})`);
    expect(blocks[0]).toMatchObject({ type: 'image', caption: null });
  });

  it('never accepts an external image URL', () => {
    const blocks = parseNewsContent('![Alt](https://evil.example/x.png)');
    expect(blocks[0]?.type).toBe('paragraph');
    expect(extractMediaIdsFromSource('![Alt](https://evil.example/x.png)')).toEqual([]);
  });

  it('rejects a media id with an invalid shape', () => {
    const blocks = parseNewsContent('![Alt](media:../../etc/passwd)');
    expect(blocks[0]?.type).toBe('paragraph');
  });

  it('rejects a data: URL', () => {
    const blocks = parseNewsContent('![Alt](data:image/png;base64,AAAA)');
    expect(blocks[0]?.type).toBe('paragraph');
  });

  it('collects referenced ids once, in order', () => {
    const source = [
      `![A](media:${MEDIA_ID})`,
      '',
      'Text',
      '',
      `![B](media:${MEDIA_ID})`,
    ].join('\n');
    expect(uniqueMediaIds(source)).toEqual([MEDIA_ID]);
  });
});

describe('contentToPlainText', () => {
  it('strips formatting and keeps the words', () => {
    const text = contentToPlainText('## Titel\n\n**Fett** und [Link](https://example.com)');
    expect(text).toContain('Titel');
    expect(text).toContain('Fett');
    expect(text).toContain('Link');
    expect(text).not.toContain('**');
  });

  it('uses the alt text of an image', () => {
    expect(contentToPlainText(`![Ein Bild](media:${MEDIA_ID})`)).toBe('Ein Bild');
  });
});
