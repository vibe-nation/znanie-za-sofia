import type { TimelinePeriod } from '../../models';
import { buildPeriodSeries, PERIOD_SERIES_PREFIX, periodContent, periodSelectionUpdate } from './periods';

const covid: TimelinePeriod = {
  id: 'covid',
  title: 'COVID-19',
  from: '2020-03-13',
  to: '2022-03-30',
  color: 'rgba(128, 128, 128, 0.2)',
  description: 'Пандемия',
  sources: [],
};

describe('periodContent', () => {
  it('spans the period in UTC-midnight epochs, as the bars beside it are drawn', () => {
    const content = periodContent(covid);
    expect(content.from).toBe(Date.UTC(2020, 2, 13));
    expect(content.to).toBe(Date.UTC(2022, 2, 30));
    expect(content.period).toEqual([content.from!, content.to!]);
    expect(content.name).toBe('COVID-19');
    expect(content.id).toBe(`${PERIOD_SERIES_PREFIX}covid`);
  });

  it('runs a period still going to now', () => {
    const before = Date.now();
    const content = periodContent({ ...covid, to: null });
    expect(content.to!).toBeGreaterThanOrEqual(before);
  });
});

describe('buildPeriodSeries', () => {
  it('draws a band in each grid, interactive in both, under the bars among them', () => {
    const [roles, lines] = buildPeriodSeries([covid], true);
    expect(roles.xAxisIndex).toBe(0);
    expect(roles.markArea.silent).toBeFalse();
    expect(roles.z).toBeLessThan(10);
    expect(lines.xAxisIndex).toBe(1);
    expect(lines.markArea.silent).toBeFalse();
    expect(roles.id.startsWith(PERIOD_SERIES_PREFIX)).toBeTrue();
    expect(roles.id).not.toBe(lines.id);
  });

  it('lets the band among the bars take the hover when there is no lines grid', () => {
    const series = buildPeriodSeries([covid], false);
    expect(series.length).toBe(1);
    expect(series[0].markArea.silent).toBeFalse();
  });

  it('fills the band with the period colour and carries its card content', () => {
    const [[start, end]] = buildPeriodSeries([covid], true)[1].markArea.data;
    expect(start.itemStyle.color).toBe(covid.color);
    expect(start.content.name).toBe('COVID-19');
    expect(start.xAxis).toBe(Date.UTC(2020, 2, 13));
    expect(end.xAxis).toBe(Date.UTC(2022, 2, 30));
  });
});

describe('period selection', () => {
  const bandStyle = (series: any) => series.markArea.data[0][0].itemStyle;

  it('fills the selected band stronger in the same hue and draws its edges', () => {
    const [roles, lines] = buildPeriodSeries([covid], true, `${PERIOD_SERIES_PREFIX}covid`);
    for (const series of [roles, lines]) {
      expect(bandStyle(series).color).toBe('rgba(128,128,128,0.36)');
      expect(bandStyle(series).borderWidth).toBe(1);
    }
  });

  it('leaves the other bands as they are', () => {
    const [roles] = buildPeriodSeries([covid], true, `${PERIOD_SERIES_PREFIX}other`);
    expect(bandStyle(roles)).toEqual({ color: covid.color, borderColor: 'transparent', borderWidth: 0 });
  });

  it('updates the band in every grid, by the ids the chart holds', () => {
    const built = buildPeriodSeries([covid], true);
    const update = periodSelectionUpdate([covid], true, null) as any[];
    expect(update.map((u) => u.id)).toEqual(built.map((s) => s.id));
    expect(bandStyle(update[1]).borderWidth).toBe(0);
  });
});
