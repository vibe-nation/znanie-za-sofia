import { buildMarkLine, buildMarkLineItems } from './series';
import { color as echartsColor } from 'echarts/core';
import { DEFAULT_EVENT_STYLE, EVENT_LINE_STYLES, eventLineStyle, selectedEventColor } from './event-styles';

describe('eventLineStyle', () => {
  it('resolves a named preset', () => {
    expect(eventLineStyle('alert')).toEqual({ color: '#ff0000', type: 'solid', width: 3 });
    expect(eventLineStyle('accent')).toEqual({ color: '#0000FF', type: 'solid', width: 2 });
    expect(eventLineStyle('warning')).toEqual({ color: '#d97706', type: 'solid', width: 2 });
  });

  /* An event that names no style draws the black hairline. */
  it('falls back to plain for an absent or unknown name', () => {
    const plain = EVENT_LINE_STYLES[DEFAULT_EVENT_STYLE];
    expect(eventLineStyle()).toEqual(plain);
    expect(eventLineStyle('')).toEqual(plain);
    expect(eventLineStyle('no-such-preset')).toEqual(plain);
    expect(plain).toEqual({ color: '#000', type: 'solid', width: 1 });
  });

  /* `highlightMarkLine` widens the resolved object in place, so two events on
     the same preset must not share one. */
  it('returns a fresh object each call', () => {
    const a = eventLineStyle('default');
    const b = eventLineStyle('default');
    expect(a).not.toBe(b);
    a.width = 99;
    expect(b.width).toBe(1);
  });
});

describe('buildMarkLineItems', () => {
  it('resolves each event style into its lineStyle', () => {
    const [alert, plain] = buildMarkLineItems([
      { name: 'Ултиматум', date: '2026-11-25', style: 'alert' },
      { name: 'Публикация', date: '2017-12-23' },
    ]);

    expect(alert.lineStyle).toEqual({ color: '#ff0000', type: 'solid', width: 3 });
    expect(plain.lineStyle).toEqual({ color: '#000', type: 'solid', width: 1 });
  });

  /* The halo and the emphasis both read `content.lineStyle`, so the resolved
     style has to reach that slot as well as the item's own. */
  it('carries the resolved style into content', () => {
    const [item] = buildMarkLineItems([{ name: 'ЕС', date: '2007-01-01', style: 'accent' }]);
    expect(item.content.lineStyle).toEqual({ color: '#0000FF', type: 'solid', width: 2 });
  });
});

describe('event tooltip', () => {
  const tooltipFor = (event: any): string => {
    const series = buildMarkLine([event], false, 0, 0, 'events', 'line-0', undefined);
    return series.markLine.tooltip.formatter({ data: series.markLine.data[0] });
  };

  it('prints the subtitle under the title', () => {
    const html = tooltipFor({
      name: 'Петър Петров става изпълнителен директор на „Топлофикация София“',
      subtitle: 'Смяна в ръководството',
      date: '2024-08-02',
    });
    const title = html.indexOf('Петър Петров става изпълнителен директор на „Топлофикация София“');
    const subtitle = html.indexOf('Смяна в ръководството');
    expect(title).toBeGreaterThan(-1);
    expect(subtitle).toBeGreaterThan(title);
  });

  it('escapes the subtitle', () => {
    const html = tooltipFor({ name: 'Събитие', subtitle: '<b>x</b>', date: '2008-09-22' });
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });

  it('adds no subtitle line when the event has none', () => {
    const withSubtitle = tooltipFor({ name: 'Събитие', subtitle: 'Роля', date: '2008-09-22' });
    const without = tooltipFor({ name: 'Събитие', date: '2008-09-22' });
    expect((without.match(/<p /g) ?? []).length).toBe((withSubtitle.match(/<p /g) ?? []).length - 1);
  });
});

describe('selectedEventColor', () => {
  const channels = (color: string) => echartsColor.parse(color).slice(0, 3);
  const sum = (color: string) => channels(color).reduce((total, channel) => total + channel, 0);

  it('makes every coloured preset brighter', () => {
    for (const { color } of Object.values(EVENT_LINE_STYLES).filter(({ color }) => color !== '#000')) {
      expect(sum(selectedEventColor(color)))
        .withContext(color)
        .toBeGreaterThan(sum(color));
    }
  });

  it('keeps the hue: a red stays red, a blue stays blue', () => {
    const [redR, redG, redB] = channels(selectedEventColor('#990000'));
    expect(redR).toBeGreaterThan(redG);
    expect(redG).toBe(redB);
    const [blueR, blueG, blueB] = channels(selectedEventColor('#0000FF'));
    expect(blueB).toBeGreaterThan(blueR);
    expect(blueR).toBe(blueG);
  });

  it('gives a near-grey a visible hue', () => {
    const [r, , b] = channels(selectedEventColor('#6b7280'));
    expect(b - r).toBeGreaterThan(50);
  });

  it('leaves black alone', () => {
    expect(channels(selectedEventColor('#000'))).toEqual([0, 0, 0]);
  });
});
