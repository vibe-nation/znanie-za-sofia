import { Pipe, PipeTransform } from '@angular/core';
import { civilDay, humanDate, humanRangeEnd } from '../services/utils';
import moment from 'moment';

@Pipe({
  name: 'humanDate',
})
export class HumanDatePipe implements PipeTransform {
  /* `openEnded` marks the end of a range — see humanRangeEnd, which the chart
     tooltip renders through as well so the two can never word it differently.
     A missing value prints nothing: the card's content is a bar's or an
     event's (`DetailContent`), and its template hands over whichever date
     fields the other kind lacks. */
  transform(value: string | number | null | undefined, openEnded = false): string {
    if (!value) return '';

    return openEnded ? humanRangeEnd(value) : humanDate(value);
  }
}

@Pipe({
  name: 'dateDiff',
})
export class HumanDateDiff implements PipeTransform {
  transform(value: string | number | (string | number | null)[] | null | undefined, full = false, dateRange = true): string {
    if (value === null || value === undefined) return '';

    let startTimestamp;
    let endTimestamp;

    /* Civil days (`civilDay`): a bar's epoch is UTC midnight of its day, and
       local time would put it on the evening before for a viewer west of
       Greenwich; an open end is the viewer's today. */
    if (dateRange) {
      const range = value as (string | number | null)[];
      startTimestamp = civilDay(range[0] ?? Date.now());
      endTimestamp = civilDay(range[1] ?? Date.now());
    } else {
      startTimestamp = civilDay(value as string | number);
      endTimestamp = civilDay(Date.now());
    }

    let startDate;
    let endDate;

    if (moment(startTimestamp) < moment(endTimestamp)) {
      startDate = moment(startTimestamp);
      endDate = moment(endTimestamp);
    } else {
      startDate = moment(endTimestamp);
      endDate = moment(startTimestamp);
    }

    const years = endDate.diff(startDate, 'years');
    startDate.add(years, 'years');

    const months = endDate.diff(startDate, 'months');
    startDate.add(months, 'months');

    const days = endDate.diff(startDate, 'days');

    if (full) {
      const parts = [];

      if (years > 0) {
        parts.push(`${years} ${years !== 1 ? 'години' : 'година'}`);
      }

      if (months > 0) {
        parts.push(`${months} ${months !== 1 ? 'месеца' : 'месец'}`);
      }

      if (days > 0) {
        parts.push(`${days} ${days !== 1 ? 'дни' : 'ден'}`);
      }

      return parts.join(', ');
    }

    if (endDate.diff(moment(startTimestamp), 'days') < 60) {
      return `${days} ${days !== 1 ? 'дни' : 'ден'}`;
    }

    if (endDate.diff(moment(startTimestamp), 'days') > 365) {
      return `${years} ${years !== 1 ? 'години' : 'година'}`;
    }

    return `${months} ${months !== 1 ? 'месеца' : 'месец'}`;
  }
}

/* An event's distance from today: „преди …“, or „след …“ for one still to
   come (the expected elections), as the chart's tooltip words it; „днес“ on
   its day, when there is no distance to give. */
@Pipe({
  name: 'fromToday',
})
export class FromTodayPipe implements PipeTransform {
  private readonly diff = new HumanDateDiff();

  transform(value: string | number | null | undefined): string {
    if (value === null || value === undefined || value === '') return '';
    const day = civilDay(value);
    const today = civilDay(Date.now());
    if (day === today) return 'днес';
    return `${day > today ? 'след' : 'преди'} ${this.diff.transform(value, true, false)}`;
  }
}
