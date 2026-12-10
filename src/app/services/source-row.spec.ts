import { mirrorLinks, sourceKind, toExcerpt, toSourceRow } from './source-row';

describe('toExcerpt', () => {
  it('returns null for an empty or missing quote', () => {
    expect(toExcerpt(undefined)).toBeNull();
    expect(toExcerpt('   ')).toBeNull();
  });

  it('drops a quote that merely repeats the title', () => {
    expect(toExcerpt('Гешев отказа да подаде оставка', 'Гешев отказа да подаде оставка ')).toBeNull();
    expect(toExcerpt('Гешев отказа да подаде оставка', 'Друго заглавие')).toEqual({ text: 'Гешев отказа да подаде оставка' });
  });

  it('splits the trailing bracketed locator from the speech', () => {
    expect(toExcerpt('Освобождавам Иван Гешев от длъжността. [Указ № 95, издаден в София на 15 юни 2023 г.]')).toEqual({
      text: 'Освобождавам Иван Гешев от длъжността.',
      locator: 'Указ № 95, издаден в София на 15 юни 2023 г.',
    });
  });

  it('leaves brackets inside the quote alone and takes only the last one', () => {
    expect(toExcerpt('Иван [Стоименов] Гешев е назначен [PDF стр. 4]')).toEqual({
      text: 'Иван [Стоименов] Гешев е назначен',
      locator: 'PDF стр. 4',
    });
    expect(toExcerpt('Иван [Стоименов] Гешев е назначен')).toEqual({ text: 'Иван [Стоименов] Гешев е назначен' });
  });

  it('keeps a quote that is nothing but a bracket as text', () => {
    expect(toExcerpt('[SDN Ent. № 31881]')).toEqual({ text: '[SDN Ent. № 31881]' });
  });
});

describe('sourceKind', () => {
  it('names videos by their host', () => {
    expect(sourceKind('https://www.youtube.com/watch?v=x')).toBe('video');
    expect(sourceKind('https://youtu.be/x')).toBe('video');
  });

  it('names encyclopaedia entries', () => {
    expect(sourceKind('https://bg.wikipedia.org/wiki/X')).toBe('reference');
  });

  it('names state acts by institutional host suffixes on a label boundary', () => {
    expect(sourceKind('https://dv.parliament.bg/DVWeb/showMaterialDV.jsp?idMat=1')).toBe('official');
    expect(sourceKind('https://pris.government.bg/document/1')).toBe('official');
    expect(sourceKind('https://iisda.government.bg/x')).toBe('official');
    expect(sourceKind('https://m.president.bg/x')).toBe('official');
    expect(sourceKind('https://sgs.justice.bg/x')).toBe('official');
    expect(sourceKind('https://www.gov.bg/x')).toBe('official');
    expect(sourceKind('https://www.mvr.bg/vratza/x')).toBe('official');
    expect(sourceKind('https://notgov.bg/x')).toBe('document');
  });

  it('names a PDF by its path, on any host and whatever follows the path', () => {
    expect(sourceKind('https://m3.chitanka.info/cache/dl/Georgi_Stoev_-_Snv_-_VIS_-_4600.pdf')).toBe('pdf');
    expect(sourceKind('https://example.bg/files/REPORT.PDF')).toBe('pdf');
    expect(sourceKind('https://example.bg/report.pdf?download=1#page=4')).toBe('pdf');
    expect(sourceKind('https://dv.parliament.bg/issue.pdf')).toBe('pdf');
  });

  it('does not take a mention of pdf outside the path for a PDF', () => {
    expect(sourceKind('https://example.bg/view?file=report.pdf')).toBe('document');
    expect(sourceKind('https://example.bg/pdf/report')).toBe('document');
    expect(sourceKind('not a url.pdf')).toBe('document');
  });

  it('falls back to a plain document for the press and for no link at all', () => {
    expect(sourceKind('https://www.mediapool.bg/x')).toBe('document');
    expect(sourceKind('')).toBe('document');
  });
});

describe('toSourceRow', () => {
  it('labels the publisher from the alias table, letting an explicit media win', () => {
    expect(toSourceRow({ name: 'x', link: ['https://bntnews.bg/a'] }).media).toBe('БНТ');
    expect(toSourceRow({ name: 'x', link: ['https://www.segabg.com/a'] }).media).toBe('segabg.com');
    expect(toSourceRow({ name: 'x', link: ['https://www.segabg.com/a'], media: 'Сега' }).media).toBe('Сега');
  });

  it('names the mirror copies after the first link', () => {
    const row = toSourceRow({ name: 'x', link: ['https://a.bg/1', 'https://bnr.bg/2', 'https://web.archive.org/3'] });
    expect(row.url).toBe('https://a.bg/1');
    expect(row.mirrors).toEqual([
      { url: 'https://bnr.bg/2', label: 'БНР' },
      { url: 'https://web.archive.org/3', label: 'web.archive.org' },
    ]);
  });

  it('prints a locator shared by the translation and the original only once', () => {
    const row = toSourceRow({ name: 'x', link: [], quote: 'Плащал е. [PDF стр. 8]', quoteOriginal: 'He paid. [PDF стр. 8]' });
    expect(row.excerpt).toEqual({ text: 'Плащал е.', locator: 'PDF стр. 8' });
    expect(row.original).toEqual({ text: 'He paid.' });
  });

  it('keeps the original locator when it differs', () => {
    const row = toSourceRow({ name: 'x', link: [], quote: 'Плащал е. [стр. 8]', quoteOriginal: 'He paid. [p. 8]' });
    expect(row.original).toEqual({ text: 'He paid.', locator: 'p. 8' });
  });

  it('handles a source with no link', () => {
    const row = toSourceRow({ name: 'Книга', date: '2001-01-01' });
    expect(row.url).toBe('');
    expect(row.kind).toBe('document');
    expect(row.media).toBe('');
    expect(row.mirrors).toEqual([]);
  });
});

describe('mirrorLinks', () => {
  it('drops exact duplicates, including a mirror that repeats the first link', () => {
    const same = 'https://www.youtube.com/watch?v=W6vj78-s5TM&t=380s';
    expect(mirrorLinks(['https://www.youtube.com/watch?v=1yNO_7Yying', same, same, same])).toEqual([{ url: same, label: 'youtube.com' }]);
    expect(mirrorLinks(['https://a.bg/1', 'https://a.bg/1'])).toEqual([]);
  });

  it('keeps the copies in their own order and labels each by publisher or host', () => {
    expect(mirrorLinks(['https://www.youtube.com/watch?v=a', 'https://www.dw.com/x', 'https://svobodnaevropa.bg/y', 'https://www.bntnews.bg/z'])).toEqual([
      { url: 'https://www.dw.com/x', label: 'dw.com' },
      { url: 'https://svobodnaevropa.bg/y', label: 'Свободна Европа' },
      { url: 'https://www.bntnews.bg/z', label: 'БНТ' },
    ]);
  });
});
