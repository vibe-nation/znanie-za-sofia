import moment from 'moment';
import 'moment/locale/bg';
import { FromTodayPipe, HumanDateDiff, HumanDatePipe } from './human-date.pipe';

/* Same contract as the helpers in services/utils.spec.ts: a date-only epoch is
   UTC midnight of a civil day, and the pipes print that day whatever timezone
   the viewer is in (run under `TZ=America/New_York` to see local-time readings
   slip a day). */
describe('HumanDatePipe', () => {
  const JUNE_14 = new Date('2013-06-14').getTime();

  beforeAll(() => moment.locale('bg'));
  afterAll(() => moment.locale('en'));

  it('prints the civil day of a date-only epoch', () => {
    expect(new HumanDatePipe().transform(JUNE_14)).toBe('14 юни 2013 г.');
  });

  it('prints an open end as „до днес“', () => {
    expect(new HumanDatePipe().transform(Date.now(), true)).toBe('до днес');
  });

  /* The card's content is a bar's or an event's, and the template hands the
     pipe whichever fields the other kind lacks. */
  it('prints nothing for a missing value', () => {
    expect(new HumanDatePipe().transform(undefined)).toBe('');
    expect(new HumanDatePipe().transform(null)).toBe('');
  });
});

describe('HumanDateDiff', () => {
  const JUNE_14 = new Date('2013-06-14').getTime();

  it('counts whole civil days between an epoch and a string', () => {
    expect(new HumanDateDiff().transform([JUNE_14, '2013-06-20'], true)).toBe('6 дни');
  });

  it('prints nothing for a missing value', () => {
    expect(new HumanDateDiff().transform(undefined, true)).toBe('');
    expect(new HumanDateDiff().transform(null, false, false)).toBe('');
  });

  it('measures an open range to the viewer’s today, just after midnight', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 10, 2, 0, 30));
    try {
      const yesterday = new Date('2026-11-01').getTime();
      expect(new HumanDateDiff().transform([yesterday, null], true)).toBe('1 ден');
      expect(new HumanDateDiff().transform([yesterday, Date.now()], true)).toBe('1 ден');
    } finally {
      jasmine.clock().uninstall();
    }
  });
});

describe('FromTodayPipe', () => {
  const DAY_MS = 24 * 3600 * 1000;
  const pipe = new FromTodayPipe();
  const civil = (ms: number) => moment(ms).format('YYYY-MM-DD');

  it('says „преди“ of a day past and „след“ of one still to come', () => {
    expect(pipe.transform(civil(Date.now() - 3 * DAY_MS))).toBe('преди 3 дни');
    expect(pipe.transform(civil(Date.now() + 3 * DAY_MS))).toBe('след 3 дни');
  });

  it('says „днес“ on the day itself, and nothing without a day', () => {
    expect(pipe.transform(civil(Date.now()))).toBe('днес');
    expect(pipe.transform(undefined)).toBe('');
  });
});
