import { chartsFileUrl, descriptionHtml, metricEditUrl, metricUrl } from './metric-description';

describe('metricUrl', () => {
  it('finds a description by the id of its line', () => {
    expect(metricUrl('toplofikacia-revenue')).toBe('data/metrics/toplofikacia-revenue.md');
  });
});

describe('metricEditUrl', () => {
  it('opens the file in the editor of the repository', () => {
    expect(metricEditUrl('toplofikacia-revenue')).toBe(
      'https://github.com/vibe-nation/znanie-za-sofia/edit/main/public/data/metrics/toplofikacia-revenue.md'
    );
  });
});

describe('chartsFileUrl', () => {
  it('shows the data file in the repository', () => {
    expect(chartsFileUrl).toBe('https://github.com/vibe-nation/znanie-za-sofia/blob/main/public/data/charts.json');
  });
});

describe('descriptionHtml', () => {
  it('turns Markdown into HTML', () => {
    const html = descriptionHtml('Първи абзац с **важна** дума.\n\n- едно\n- две\n');
    expect(html).toContain('<strong>важна</strong>');
    expect(html).toContain('<li>едно</li>');
  });

  it('is empty when there is no text yet', () => {
    expect(descriptionHtml(undefined)).toBe('');
    expect(descriptionHtml('  \n')).toBe('');
  });

  it('is empty when a server answers a missing file with the page of the app', () => {
    expect(descriptionHtml('<!doctype html>\n<html><body><app-root></app-root></body></html>')).toBe('');
    expect(descriptionHtml('\n<!DOCTYPE html><html></html>')).toBe('');
  });
});
