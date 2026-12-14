import type { TimelineEvent } from '../models';
import { electionLineSeries, expectedCouncils } from './chart/expected-election';
import { EXPECTED_ELECTIONS_TITLE, upcomingElections } from './expected-election';
import { buildEventLines } from './event-lines';
import { buildMarkLineItems } from './chart/series';
import { echoLineData } from './chart/utils';

const election = (date: string, title = EXPECTED_ELECTIONS_TITLE): TimelineEvent => ({ title, date, style: 'dashed', sources: [] });

describe('upcomingElections', () => {
  it('takes every expected elections still to come, the earliest first', () => {
    const events = [election('2031-10-26'), election('2027-10-31'), election('2023-10-29')];
    expect(upcomingElections(events, '2026-12-14').map((e) => e.date)).toEqual(['2027-10-31', '2031-10-26']);
  });

  it('keeps an election on its own day, and none once all are past', () => {
    expect(upcomingElections([election('2027-10-31')], '2027-10-31').length).toBe(1);
    expect(upcomingElections([election('2027-10-31')], '2027-11-01')).toEqual([]);
  });

  it('leaves out events of another title, and copes with no file', () => {
    expect(upcomingElections([election('2027-01-01', 'Друго събитие')], '2026-12-14')).toEqual([]);
    expect(upcomingElections(null, '2026-12-14')).toEqual([]);
  });
});

describe('expectedCouncils', () => {
  const running = { value: ['2023-11-13', '2027-11-13'] as [string, string] };

  it('draws the council the next elections elect, up to the elections after them', () => {
    expect(expectedCouncils(running, [election('2027-10-31'), election('2031-10-26')])).toEqual([{ name: '2027 – 2031', value: ['2027-11-13', '2031-11-13'] }]);
  });

  it('draws none with the next elections alone, or without a running council', () => {
    expect(expectedCouncils(running, [election('2027-10-31')])).toEqual([]);
    expect(expectedCouncils(undefined, [election('2027-10-31'), election('2031-10-26')])).toEqual([]);
    expect(expectedCouncils(running, [])).toEqual([]);
  });
});

describe('electionLineSeries', () => {
  it('draws each event as its own dashed line, with a card of its own', () => {
    const series = electionLineSeries('x', [{ ...election('2027-10-31'), description: 'Прогноза' }, election('2031-10-26')]);
    const [first, second] = series.markLine.data;
    expect(series.markLine.silent).toBeFalse();
    expect(first.xAxis).toBe('2027-10-31');
    expect(second.xAxis).toBe('2031-10-26');
    expect(first.lineStyle.type).toBe('dashed');
    expect(first.content).toEqual(jasmine.objectContaining({ name: EXPECTED_ELECTIONS_TITLE, date: '2027-10-31', description: 'Прогноза' }));
    expect(first.content.id).toBe(`event|2027-10-31|${EXPECTED_ELECTIONS_TITLE}`);
    expect(second.content.id).toBe(`event|2031-10-26|${EXPECTED_ELECTIONS_TITLE}`);
  });

  it('draws nothing without an election, keeping its id', () => {
    const series = electionLineSeries('x', []);
    expect(series.id).toBe('x');
    expect(series.markLine.data).toEqual([]);
  });
});

describe('the timeline’s election lines', () => {
  it('put „Избори“ over the expected elections alone, and not on their copy under the lines', () => {
    const [vote, other] = buildEventLines([election('2027-10-31'), election('2027-01-01', 'Друго събитие')], []);
    expect(vote.input.label?.formatter).toBe('Избори');
    expect(other.input.label).toBeUndefined();
    const [drawn] = buildMarkLineItems([vote.input]);
    expect(drawn.label.show).toBeTrue();
    expect(echoLineData([drawn])[0].label).toEqual({ show: false });
  });
});
