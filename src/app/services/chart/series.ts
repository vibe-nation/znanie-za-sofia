import * as echarts from 'echarts/core';
import { humanDateDiff, humanDate, humanRangeEnd } from '../utils';
import moment from 'moment/moment';
import { assignLanes, groupsByTag, needsDarkText, hexToRgba, MARK_LINE_EMPHASIS_WIDTH, markLineHaloId } from './utils';
import {
  EventContent,
  GanttContent,
  GanttItem,
  GanttValue,
  SEL_DIMMED,
  SEL_NONE,
  SEL_RELATED,
  SEL_SELECTED,
  V,
  decodeLabel,
  encodeLabel,
  type ElectionCard,
} from './content';
import type { PartyTie } from './company-parties';
import { logoAtHeight, partyLogoByName } from '../party-logos';
import { PersonPhoto, exactNameKey, indexPeople } from '../person-photo';
import { PersonPill, personPillsHtml, toPersonPills } from '../person-pill';
import { eventLineStyle } from './event-styles';
import { UNNAMED_BAR_COLOR, assignBarColors } from './bar-colors';
import { listsPeople } from '../role-order';
import { SeatGroup, majorityOf, seatRows, totalSeats } from '../council-seats';
import { VOTE_SIDE_COLORS, VOTE_SIDE_INK, type VoteSide } from '../council-vote';
import { isWoman } from '../gender';

const MIN_LANE_HEIGHT_FOR_LABEL = 12;
/* The name inside a bar: drawn and measured in the same font. */
const LABEL_FONT_SIZE = 13;
const LABEL_FONT = `${LABEL_FONT_SIZE}px "Sofia Sans"`;
/* Clears the emphasis z2 lift (1) with room to spare, so the name inside a bar
   stays on top of it whether the bar is hovered, selected or at rest. */
const LABEL_Z2 = 5;
/* The names `renderItem` gives a bar's parts, so the opacity sliders' live
   paint (`live-paint.ts`) can find each one on the chart. */
export const BAR_PART = { past: 'past', future: 'future', accent: 'accent', label: 'label', badge: 'badge', mandate: 'mandate' } as const;
/* The badge's diameter, and the narrowest bar it is drawn on: past that it
   would hide the bar. */
const BADGE_SIZE = 14;
const MIN_BAR_WIDTH_FOR_BADGE = BADGE_SIZE + 6;
/* The unserved rest of a dimmed term is drawn this much fainter than the
   served part — here and in the live paint. */
export const FUTURE_DIM_FACTOR = 0.25;
const MARK_LINE_HALO_Z = 19;
const textWidthCache = new Map<string, number>();

/* The office's term in force today, when the law fixes its end: of the terms in
   a group's `mandate`, only the one still running reaches past now. */
export function runningTerm(mandate: any[] | undefined, now: number): any | undefined {
  return mandate?.find((m: any) => m.value[1] !== null && +new Date(m.value[0]) <= now && now < +new Date(m.value[1]));
}

/* Diagonal stripes in the holder's colour over a faint wash of it: the same bar
   carried on, but plainly a term not yet served. Drawn at device resolution and
   scaled back, so the stripes stay crisp on a high-DPI screen. One per colour,
   strength and pixel ratio — `hover` is the denser, darker version shown under
   the cursor, and a browser zoom changes the ratio, so a tile drawn for the old
   one would come back blurred. */
const hatchCache = new Map<string, any>();
export function mandateHatch(color: string, hover = false): any {
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const key = `${color}|${hover}|${dpr}`;
  const cached = hatchCache.get(key);
  if (cached) return cached;
  const size = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = hexToRgba(color, hover ? 0.3 : 0.12);
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = hexToRgba(color, hover ? 0.85 : 0.5);
  ctx.lineWidth = hover ? 2 : 1.5;
  ctx.beginPath();
  /* The diagonal plus its two wrapped corner stubs tile without a seam. */
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(-1, 1);
  ctx.lineTo(1, -1);
  ctx.moveTo(size - 1, size + 1);
  ctx.lineTo(size + 1, size - 1);
  ctx.stroke();
  const pattern = { image: canvas, repeat: 'repeat', scaleX: 1 / dpr, scaleY: 1 / dpr };
  hatchCache.set(key, pattern);
  return pattern;
}

/**
 * @param people Portrait roster used to illustrate each bar; the person is `item.name`.
 * @param colors The colour of each name (`assignBarColors`). Worked out from
 *   `groups` when left out; a caller that shows only some of its rows passes
 *   the colours of them all, so that hiding a row repaints nothing.
 */
export function buildGanttChart(
  groups: any,
  index = 0,
  z = 1,
  seriesId: string,
  people: readonly PersonPhoto[] = [],
  colors: ReadonlyMap<string, string> = assignBarColors(groups)
) {
  const data: GanttItem[] = [];
  /* An explicit `item.color` comes first — for rows whose bars are a
     deliberate scale rather than one colour a person (the owners of
     „Топлофикация София“, the council's groups). */
  const colorOf = (item: any): string => item.color ?? colors.get(item.name ?? '') ?? UNNAMED_BAR_COLOR;
  let baseIndex = 0;
  const { groups: sorted, tagAt } = groupsByTag(groups);
  /* One normalisation per roster entry, not one per entry per bar. */
  const byName = indexPeople(people);

  sorted.forEach((group: any, groupIdx: number) => {
    if (tagAt.has(groupIdx)) {
      baseIndex += 1;
    }
    const items = group.items;

    items.sort((a: any, b: any) => {
      const aValue = a.name || '';
      const bValue = b.name || '';
      return aValue === '' && bValue !== '' ? -1 : aValue !== '' && bValue === '' ? 1 : 0;
    });

    const lanes = items.length ? assignLanes(items) : [];
    /* A group's `badgeStatuses` names the `status`es whose bars carry a white
       disc with the status' first letter — `["временно"]` marks the temporary
       appointments, made until a competition is held, with a „В“. */
    const isBadged = (item: any) => !!item.status && !!group.badgeStatuses?.includes(item.status);
    const badgeOf = (item: any) => (isBadged(item) ? item.status.charAt(0).toLocaleUpperCase('bg') : '');
    const totalLanes = items.length ? Math.max(...lanes) + 1 : 1;

    items.forEach((item: any, idx: number) => {
      const from = new Date(item.value[0]).getTime();
      const to = item.value[1] === null ? new Date().getTime() : new Date(item.value[1]).getTime();
      const isOngoing = item.value[1] === null;
      const name = item.name ?? '';
      const color = colorOf(item);

      const content: GanttContent = {
        /* Group, name and start day: the same person can hold the same office
           twice, and only the day tells those two bars apart. */
        id: `${group.name}|${name}|${item.value[0]}`,
        chart: 'gantt',
        group: group.name,
        groupTitle: group.fullTitle,
        title: item.title,
        ...(isBadged(item) ? { status: item.status } : {}),
        /* A row of bodies says so on each bar, so that the bars sharing a
           name are not lit and listed as one person's offices. */
        ...(listsPeople(group) ? {} : { people: false as const }),
        name: name,
        description: item?.description,
        comment: item?.comment,
        seats: item.seats,
        /* Put on the tenure by `tieRoleParties`, where the person has any. */
        ...(item.parties?.length ? { parties: item.parties } : {}),
        sources: item.sources,
        period: [from, to],
        from: from,
        to: to,
        type: item.type,
        info: item.info ?? '',
        /* Resolved once here so the tooltip and the detail card, which read the
           same `content`, can never disagree about who this bar shows. Exact match
           only — see indexPeople and personByExactName. */
        photo: byName.get(exactNameKey(name))?.photo,
      };
      const value: GanttValue = [
        baseIndex + lanes[idx],
        from,
        to,
        encodeLabel(item.name),
        item?.type ?? 'null',
        item.style ?? 'gantt',
        isOngoing ? 1 : 0,
        SEL_NONE,
        1,
        badgeOf(item),
      ];
      data.push({ content, name, value, itemStyle: { color } });
    });

    /* The rest of the office's current term, from now to the day it legally
       ends, in the lane and colour of whoever holds it now — the holder's bar
       stops at now, and this carries it on to the end of the term. A vacant
       office draws nothing: with no one in the post there is no one to carry
       the term on. Not an item of the group, so `assignLanes` (and the row count
       in buildGanttCategories) never sees it: it starts where every ongoing bar
       ends. */
    const now = Date.now();
    const term = runningTerm(group.mandate, now);
    let holderIdx = -1;
    items.forEach((item: any, idx: number) => {
      if (item.value[1] !== null) return;
      if (holderIdx < 0 || item.value[0] > items[holderIdx].value[0]) holderIdx = idx;
    });
    if (term && holderIdx >= 0) {
      const holder = items[holderIdx];
      const color = colorOf(holder);
      const termFrom = new Date(term.value[0]).getTime();
      const termTo = new Date(term.value[1]).getTime();

      const content: GanttContent = {
        id: `${group.name}|мандат|${term.value[0]}`,
        chart: 'gantt',
        group: group.name,
        groupTitle: group.fullTitle,
        title: 'Мандат',
        name: '',
        comment: term.comment,
        sources: term.sources,
        period: [termFrom, termTo],
        from: termFrom,
        to: termTo,
        type: 'mandate',
        info: '',
      };
      const value: GanttValue = [baseIndex + lanes[holderIdx], now, termTo, encodeLabel(undefined), 'mandate', 'gantt', 0, SEL_NONE, 1, ''];
      data.push({ content, name: '', value, itemStyle: { color } });
    }

    baseIndex += totalLanes;
  });

  return {
    type: 'custom',
    id: seriesId,
    tooltip: {
      formatter: timeRangeLabel,
    },
    renderItem: function (params: any, api: any) {
      const type = api.value(V.type);
      const style = api.value(V.style);
      const ongoing = api.value(V.ongoing) === 1;
      const selState = api.value(V.sel);
      const isClicked = selState === SEL_SELECTED;
      const isLit = isClicked || selState === SEL_RELATED;
      const dimFactor = selState === SEL_DIMMED ? (api.value(V.dim) as number) : 1;

      const label = decodeLabel(api.value(V.label));

      const categoryIndex = api.value(V.lane);
      const start = api.coord([api.value(V.from), categoryIndex]);
      const end = api.coord([api.value(V.to), categoryIndex]);

      /* The clicked bar grows into the gap its lane already leaves free, so it
         reads as raised out of the row without touching the lane above. The
         growth is proportional — thin lanes on a crowded row keep their gap. */
      const laneHeight = api.size([0, 1])[1] * (isClicked ? 0.98 : 0.8);
      const laneY = start[1] - laneHeight / 2;
      const barWidth = end[0] - start[0];

      const coordSys = {
        x: params.coordSys.x,
        y: params.coordSys.y,
        width: params.coordSys.width,
        height: params.coordSys.height,
      };

      const mainColor = api.visual('color');

      /* The unserved rest of a term: striped, unoutlined and square on the left,
         where it meets the holder's bar at the now line. Under the cursor the
         hatch turns denser and darker. */
      if (type === 'mandate') {
        const termShape = echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: barWidth, height: laneHeight }, coordSys);
        if (!termShape) return null;
        return {
          type: 'rect',
          name: BAR_PART.mandate,
          shape: { ...termShape, r: [0, 3, 3, 0] },
          style: {
            fill: mandateHatch(mainColor),
            opacity: isLit ? 1 : dimFactor,
          },
          emphasis: {
            style: {
              fill: mandateHatch(mainColor, true),
              opacity: 1,
            },
          },
        };
      }

      const accentW = Math.min(4, barWidth);
      const visibleStartX = Math.max(start[0], coordSys.x);
      const visibleEndX = Math.min(end[0], coordSys.x + coordSys.width);
      const visibleWidth = visibleEndX - visibleStartX;

      let labelWidth = textWidthCache.get(label);
      if (labelWidth === undefined) {
        labelWidth = echarts.format.getTextRect(label, LABEL_FONT).width;
        textWidthCache.set(label, labelWidth);
      }
      /* A badged status gets a white disc with its letter just past the accent,
         at the start of what is on screen, and pushes the name along after it. */
      const badgeLetter = String(api.value(V.badge) ?? '');
      const badge = !!badgeLetter && visibleWidth >= MIN_BAR_WIDTH_FOR_BADGE && laneHeight >= BADGE_SIZE;
      const badgeSpace = badge ? BADGE_SIZE + 4 : 0;
      const text = label && visibleWidth > labelWidth + accentW + badgeSpace + 16 && barWidth >= 60 && laneHeight >= MIN_LANE_HEIGHT_FOR_LABEL ? label : '';

      const nowX = api.coord([Date.now(), categoryIndex])[0];
      const splitX = Math.min(Math.max(nowX, start[0]), end[0]);
      const hasPast = splitX > start[0];
      const hasFuture = splitX < end[0];

      const pastShape = hasPast ? echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: splitX - start[0], height: laneHeight }, coordSys) : null;

      const futureShape = hasFuture ? echarts.graphic.clipRectByRect({ x: splitX, y: laneY, width: end[0] - splitX, height: laneHeight }, coordSys) : null;

      const accentShape = echarts.graphic.clipRectByRect({ x: start[0], y: laneY, width: accentW, height: laneHeight }, coordSys);

      const pastR: any = hasFuture ? [3, 0, 0, 3] : ongoing ? [3, 0, 0, 3] : [3, 3, 3, 3];
      const futureR: any = hasPast ? [0, 3, 3, 0] : [3, 3, 3, 3];

      const pastOpacity = isLit ? 1 : dimFactor;
      const futureOpacity = isLit ? 0.55 : FUTURE_DIM_FACTOR * dimFactor;
      /* The clicked bar has to stay findable among a whole career lit at once,
         so it alone gets the ink ring and the shadow beneath it — one element
         per selection, which is what keeps the blur affordable. Its relatives
         keep the plain hairline, a step up from the resting one. */
      const pastStroke = isClicked ? '#0f172a' : isLit ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.22)';
      const futureStroke = isClicked ? 'rgba(15,23,42,0.6)' : isLit ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.1)';
      const clickedShadow = isClicked ? { shadowBlur: 7, shadowColor: 'rgba(15,23,42,0.45)', shadowOffsetY: 1 } : null;
      const darkText = needsDarkText(mainColor, pastOpacity);

      const textX = visibleStartX + accentW + 6 + badgeSpace;
      const textY = laneY + laneHeight / 2;
      const badgeCx = visibleStartX + accentW + 3 + BADGE_SIZE / 2;
      const badgeOpacity = isLit ? 1 : dimFactor;

      const markLineBorder = style === 'markLine';

      return (
        (pastShape || futureShape) && {
          type: 'group',
          children: [
            pastShape && {
              type: 'rect',
              name: BAR_PART.past,
              transition: ['shape'],
              shape: { ...pastShape, r: pastR },
              style: {
                fill: mainColor,
                stroke: markLineBorder ? '#000' : pastStroke,
                lineWidth: markLineBorder || isClicked ? 2 : 1,
                opacity: pastOpacity,
                /* Only the visible half carries it: a shadow on both halves
                   draws a seam down the middle where the two rects meet. */
                ...(clickedShadow ?? {}),
              },
              emphasis: {
                style: {
                  opacity: Math.min(pastOpacity + 0.1, 1),
                  stroke: 'rgba(0,0,0,0.55)',
                  lineWidth: 1.5,
                },
              },
            },
            futureShape && {
              type: 'rect',
              name: BAR_PART.future,
              shape: { ...futureShape, r: futureR },
              style: {
                fill: mainColor,
                stroke: futureStroke,
                lineWidth: isClicked ? 2 : 1,
                opacity: futureOpacity,
                ...(hasPast ? {} : (clickedShadow ?? {})),
              },
              emphasis: {
                style: {
                  opacity: Math.min(futureOpacity + 0.15, 1),
                },
              },
            },
            accentShape && {
              type: 'rect',
              name: BAR_PART.accent,
              shape: { ...accentShape, r: [3, 0, 0, 3] },
              style: {
                fill: 'rgba(0,0,0,0.28)',
                opacity: dimFactor,
              },
            },
            badge
              ? {
                  type: 'group',
                  name: BAR_PART.badge,
                  children: [
                    {
                      type: 'circle',
                      z2: LABEL_Z2,
                      shape: { cx: badgeCx, cy: textY, r: BADGE_SIZE / 2 },
                      style: { fill: '#fff', stroke: 'rgba(0,0,0,0.25)', lineWidth: 1, opacity: badgeOpacity },
                    },
                    {
                      type: 'text',
                      z2: LABEL_Z2 + 1,
                      style: {
                        text: badgeLetter,
                        x: badgeCx,
                        y: textY + 0.5,
                        fill: '#1e293b',
                        fontFamily: 'Sofia Sans',
                        fontSize: 10,
                        fontWeight: 700,
                        textAlign: 'center',
                        textVerticalAlign: 'middle',
                        opacity: badgeOpacity,
                      },
                    },
                  ],
                }
              : null,
            text
              ? {
                  type: 'text',
                  name: BAR_PART.label,
                  /* Custom series stamp `z2EmphasisLift = 1` on every element they
                     create (CustomView.js), so hovering a bar lifts its rects from
                     z2 0 to 1 — above this label, which is a sibling rather than a
                     child of the rect, and the opaque bar then paints over its own
                     name. Sitting the label above the lift is what keeps it
                     readable under the cursor. */
                  z2: LABEL_Z2,
                  style: {
                    text,
                    x: textX,
                    y: textY,
                    fill: darkText ? '#1e293b' : '#FFF',
                    fontFamily: 'Sofia Sans',
                    fontSize: LABEL_FONT_SIZE,
                    textAlign: 'left',
                    textVerticalAlign: 'middle',
                    width: Math.max(0, visibleEndX - textX - 6),
                    overflow: 'truncate',
                    opacity: dimFactor,
                  },
                }
              : null,
          ].filter(Boolean),
        }
      );
    },
    encode: {
      x: [V.from, V.to],
      y: V.lane,
    },
    data: data,
    z: z,
    xAxisIndex: index,
    yAxisIndex: index,
  };
}

export function buildMarkLineItems(items: any[], showLabels = false, seriesName = '', style: any = undefined): any[] {
  return items.map((item: any) => {
    const axis: any = {};
    if (item.date) axis.xAxis = item.date;
    if (item.value) axis.yAxis = item.value;

    /* An event names a preset, it does not carry a lineStyle — see
       `event-styles.ts`. An unnamed one gets `plain`. */
    const lineStyle = eventLineStyle(item?.style);

    /* An event may bring a label of its own: the word „Избори“ over an
       expected election's line (`electionLabel`). */
    const label = item?.label ?? (showLabels ? { show: true, position: 'start', formatter: item?.name ?? '' } : { show: false });

    const content: EventContent = {
      name: item.name ?? seriesName,
      subtitle: item.subtitle,
      sources: item.sources,
      description: item.description,
      comment: item.comment,
      date: item.date,
      persons: item.persons ?? [],
      /* Portraits for the tooltip pills; resolved by the caller, which is the
         only place that holds the portrait roster. A caller that
         skips them still gets named pills, just with initials for portraits. */
      personPills: item.personPills ?? toPersonPills(item.persons ?? [], []),
      lineStyle,
    };

    return {
      name: item?.name,
      label,
      content,
      ...(style ?? {}),
      ...axis,
      lineStyle,
    };
  });
}

/* An event line's tooltip, shared by the line among the bars and its copy
   under the lines (`buildEventLineEcho`), so either one reads the same. */
export function eventLineTooltip(seriesColor?: string, text = '', seriesName = '') {
  return {
    formatter: function (params: any) {
      if (params.data.xAxis) {
        const color = seriesColor ?? params.data?.lineStyle?.color ?? '#000066';
        const title = text.length > 0 ? text.replace('{name}', params.data.name) : params.data.name || seriesName;
        const persons: PersonPill[] = params.data?.content?.personPills ?? [];
        /* The day is the item's own `date`, never `params.data.value`: that
           is the axis value, which ECharts parses as *local* midnight, and
           read back in UTC (humanDate) it is the evening before for anyone
           east of Greenwich. */
        const date = params.data?.content?.date ?? params.data.value;
        return renderEventTooltip(color, title, date, persons, params.data?.content?.subtitle);
      } else {
        const color = seriesColor ?? params.data?.lineStyle?.color ?? '#000066';
        const value = params.data.value;
        const title = text.length > 0 ? text.replace('{name}', params.data.name) : params.data.name;

        return `<div style="font-family:'Sofia Sans',sans-serif;max-width:360px;min-width:180px;border-left:4px solid ${color};padding:12px 14px;white-space:normal;word-wrap:break-word;">
          <div style="font-size:14px;font-weight:700;color:#0f1115;margin-bottom:6px;">${escapeHtml(title)}</div>
          <div style="font-size:13px;font-weight:600;color:#1f2937;">${escapeHtml(String(value))}%</div>
        </div>`;
      }
    },
  };
}

export function buildMarkLine(items: any, showLabels: boolean, xAxisIndex = 0, yAxisIndex = 0, seriesName: string, seriesId: string, style: any, text = '') {
  const data = buildMarkLineItems(items, showLabels, seriesName, style);
  const seriesColor = style?.[seriesName]?.lineStyle.color;

  return {
    type: 'line',
    id: seriesId,
    name: seriesName,
    data: [],
    markLine: {
      z: 20,
      data: data,
      tooltip: eventLineTooltip(seriesColor, text, seriesName),
      silent: false,
      animation: false,
      symbol: 'none',
      /* The hover: ECharts swaps the line under the cursor into this state and
         back out of it inside zrender — a 2 ms repaint, no setOption. Only the
         width and the opacity are set, so the line keeps its own colour and
         dash; a dimmed line comes up to full opacity exactly as a lit one
         does. The rims stay with the selected line and the search hits
         (`paintEventLineData`): one zrender state cannot draw a second,
         wider stroke under the line. */
      emphasis: {
        lineStyle: {
          width: MARK_LINE_EMPHASIS_WIDTH,
          opacity: 1,
        },
      },
    },
    xAxisIndex: xAxisIndex,
    yAxisIndex: yAxisIndex,
    color: seriesColor,
    z: 20,
  };
}

/* The white rim behind an emphasised event line lives in its own series rather
   than as extra entries in `line-{idx}`'s markLine data: growing that array
   re-binds the hovered element to a neighbouring data item, and ECharts then
   reports the wrong event for every subsequent hover. Silent, so it is never a
   hover or click target itself, and `z` one below the lines so it paints under
   them but still above the gantt bars. */
export function buildMarkLineHalo(xAxisIndex: number, yAxisIndex: number, seriesId: string) {
  return {
    type: 'line',
    id: seriesId,
    data: [],
    silent: true,
    markLine: {
      z: MARK_LINE_HALO_Z,
      data: [],
      silent: true,
      animation: false,
      symbol: 'none',
      label: { show: false },
      tooltip: { show: false },
      emphasis: { disabled: true },
    },
    xAxisIndex,
    yAxisIndex,
    z: MARK_LINE_HALO_Z,
  };
}

/* Under the lines a line series draws at z 4 (`lineSeries` in chart.ts): the
   event lines' copy and its rims sit beneath the data, over the period bands
   (z 1). */
const EVENT_LINE_ECHO_Z = 3;
const EVENT_LINE_ECHO_HALO_Z = 2;

/**
 * The event lines carried on down through the lines' grid, so a day reads
 * across both grids as one line: a markLine stops at its
 * grid's edges, so the lower stretch is a second series in that grid. The page
 * hands it the same paint as `line-0` — opacity, width, selection — and the
 * rims in a halo series under it. It is a line of its own to
 * the pointer: it shows the event's tooltip, a click on it opens the event
 * (its series id starts `line-`, like the one among the bars), and its hover
 * lights its twin among the bars and the other way round
 * (`mirrorEventLineHover`). It sits under the lines' data (z 3 against 4), so
 * where the two cross the points keep the pointer. The rims stay silent.
 *
 * @returns The halo series, then the lines', both empty until painted.
 */
export function buildEventLineEcho(xAxisIndex: number, yAxisIndex: number, seriesId: string) {
  const halo = {
    type: 'line',
    id: markLineHaloId(seriesId),
    data: [],
    silent: true,
    markLine: {
      z: EVENT_LINE_ECHO_HALO_Z,
      data: [],
      silent: true,
      animation: false,
      symbol: 'none',
      label: { show: false },
      tooltip: { show: false },
      emphasis: { disabled: true },
    },
    xAxisIndex,
    yAxisIndex,
    z: EVENT_LINE_ECHO_HALO_Z,
  };
  const lines = {
    type: 'line',
    id: seriesId,
    data: [],
    markLine: {
      z: EVENT_LINE_ECHO_Z,
      data: [],
      silent: false,
      animation: false,
      symbol: 'none',
      label: { show: false },
      tooltip: eventLineTooltip(),
      emphasis: { lineStyle: { width: MARK_LINE_EMPHASIS_WIDTH, opacity: 1 } },
    },
    xAxisIndex,
    yAxisIndex,
    z: EVENT_LINE_ECHO_Z,
  };
  return [halo, lines];
}

export function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MONTHS = 'януари|февруари|март|април|май|юни|юли|август|септември|октомври|ноември|декември';
const DAY_MONTH = new RegExp(`(\\d{1,2}) (${MONTHS})`, 'g');
const MONTH_YEAR = new RegExp(`(${MONTHS}) (\\d{4})`, 'g');

/**
 * Running text of a tooltip with its dates held together: a line that wraps
 * should not leave „г.“ alone at the start of the next one, nor split
 * „11 юни 2026 г.“ or „17.10.2024 г.“ in two. The spaces inside a date become
 * no-break ones; the rest of the text wraps as before.
 */
export function keepDatesWhole(text: string): string {
  return text
    .replace(/(\d) (г\.|ч\.)/g, '$1 $2')
    .replace(DAY_MONTH, '$1 $2')
    .replace(MONTH_YEAR, '$1 $2');
}

/* An event line's tooltip, for an event off the chart: the chronicle shows it
   on hover over a headline, so the row and its line read the same. The colour
   is the line's own — what the formatter above falls back to when the series
   carries no style, as the page's events series never does. */
export function eventTooltipHtml(event: { title: string; date: string; style?: string; subtitle?: string }, persons: PersonPill[]): string {
  return renderEventTooltip(eventLineStyle(event.style).color, event.title, event.date, persons, event.subtitle);
}

function renderEventTooltip(color: string, title: string, dateValue: number | string, persons: PersonPill[], subtitle?: string): string {
  const now = Date.now();
  const eventMs = new Date(dateValue).getTime();
  const isPast = eventMs < now;
  const diffText = isPast ? `преди ${humanDateDiff(eventMs, now)}` : `след ${humanDateDiff(now, eventMs)}`;

  const dateStr = humanDate(eventMs);
  const safeTitle = escapeHtml(title);
  const spine = `<span style="position:absolute;left:0;top:0;bottom:0;width:4px;background:${color};"></span>`;

  /* pre-line: a title that is a dialogue keeps its lines, split on \n. */
  const titleBlock = `
    <div style="padding:18px 22px 14px 22px;position:relative;">
      <span aria-hidden="true" style="position:absolute;left:12px;top:8px;font-family:Georgia,'Times New Roman',serif;font-size:44px;line-height:1;color:${hexToRgba(color, 0.18)};font-weight:700;user-select:none;">„</span>
      <p style="margin:0;padding:0 0 0 22px;font-size:17px;font-weight:500;line-height:1.42;color:#0f1115;letter-spacing:-0.005em;max-width:52ch;white-space:pre-line;">${safeTitle}</p>
      ${subtitle ? `<p style="margin:4px 0 0 0;padding:0 0 0 22px;font-size:14.5px;font-weight:500;line-height:1.35;color:#0f1115;max-width:52ch;">${escapeHtml(subtitle)}</p>` : ''}
    </div>`;

  const dashedRule = `<div style="margin:0 22px;border-top:1px dashed rgba(15,17,21,0.14);"></div>`;

  const dateRow = `
    <div style="padding:11px 22px 12px 22px;display:flex;align-items:baseline;justify-content:space-between;gap:14px;flex-wrap:wrap;line-height:1.3;">
      <span style="font-size:15.5px;font-weight:700;color:#0f1115;letter-spacing:-0.005em;font-variant-numeric:tabular-nums;white-space:nowrap;">
        ${escapeHtml(dateStr)}
      </span>
      <span style="font-size:15.5px;font-weight:500;color:#0f1115;letter-spacing:-0.005em;white-space:nowrap;">
        ${escapeHtml(diffText)}
      </span>
    </div>`;

  /* Same pill as the detail card's, styled by the global `.person-pill` rules — see
     `services/person-pill.ts`. Everything else in this tooltip is styled inline. */
  let personsBlock = '';
  if (persons.length > 0) {
    personsBlock = `
      <div class="person-pills--large" style="padding:0 22px 16px 22px;display:flex;flex-wrap:wrap;gap:6px;">
        ${personPillsHtml(persons)}
      </div>`;
  }

  return `<div style="position:relative;font-family:'Sofia Sans',sans-serif;max-width:500px;min-width:320px;background:#ffffff;color:#0f1115;white-space:normal;word-wrap:break-word;">
    ${spine}
    ${titleBlock}
    ${dashedRule}
    ${dateRow}
    ${personsBlock}
  </div>`;
}

export function buildCurrentDateLine(axisIndex = 0) {
  /* The current moment, not today's midnight: ongoing bars end at `now` and split
     past/future there too, so a midnight line would leave them running up to a
     day past it — visible as soon as the chart is zoomed in. */
  const currentDate = new Date();

  const dateDisplay = moment().format('D MMMM YYYY');

  const result: any = {
    type: 'line',
    data: [],
    markLine: {
      z: 20,
      /* A single line in the bright green of the tooltip's rule. */
      data: [
        {
          xAxis: currentDate.getTime(),
          lineStyle: {
            color: '#00e676',
            type: 'solid',
            width: 3,
          },
          label: {
            show: false,
          },
        },
      ],
      tooltip: {
        formatter: () =>
          `<div style="font-family:'Sofia Sans',sans-serif;min-width:160px;border-left:4px solid #00e676;padding:10px 14px;">
            <div style="font-size:13px;font-weight:700;color:#00873d;margin-bottom:4px;">Днес</div>
            <div style="font-size:14px;font-weight:600;color:#0f1115;">${dateDisplay}</div>
          </div>`,
      },
      silent: false,
      animation: false,
      symbol: 'none',
    },
    xAxisIndex: axisIndex,
    yAxisIndex: axisIndex,
    z: 20,
  };

  return result;
}

/** The same line on a series of the kind the bars are, for a page that brings
    ECharts no other. */
export function buildCurrentDateRule(id: string): any {
  return { ...buildCurrentDateLine(), id, type: 'custom', renderItem: () => null };
}

/* A byline that begins with a party's name has the party's logo in its place,
   the name being the logo's alternative text; what follows („до 24 април
   2025 г.“) stays. Sized here, over the reset's `height: auto`, so that the
   tooltip is measured right before the image loads. */
function bylineHtml(byline: string, logo: GanttContent['bylineLogo']): string {
  if (!logo || !byline.startsWith(logo.name)) return ` · ${escapeHtml(byline)}`;
  return ` ${logoHtml(logo)}${escapeHtml(byline.slice(logo.name.length))}`;
}

function logoHtml({ src, name, width, height }: NonNullable<GanttContent['bylineLogo']>, margin = '0 0 0 6px'): string {
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(name)}" style="display:inline-block;vertical-align:middle;margin:${margin};width:${width}px;height:${height}px;max-width:none;" />`;
}

/* The list an independent was elected on, in a row under the byline: the
   list's logo for its name, as after a name, where there is one. */
function electedHtml(elected: string | undefined, logo: GanttContent['bylineLogo']): string {
  if (!elected) return '';
  const text = logo && elected.endsWith(logo.name) ? `${escapeHtml(elected.slice(0, -logo.name.length).trimEnd())}${logoHtml(logo)}` : escapeHtml(elected);
  return `<div style="margin-top:4px;font-size:13px;font-weight:500;color:#4b5563;">${text}</div>`;
}

export function timeRangeLabel(params: any) {
  const c: GanttContent | undefined = params.data?.content;
  if (!c) return '';

  const fromTxt = humanDate(c.from);
  const toTxt = humanRangeEnd(c.to);
  const diff = humanDateDiff(c.from, c.to ?? new Date().getTime());
  const fill = params.data?.itemStyle?.color ?? params.color ?? '#3b82f6';

  /* Every data field is escaped, as the event tooltip's are: the card prints
     the same text through Angular's interpolation, so a `<` or `&` in a comment
     has to read the same here rather than break the markup. */
  const rawTitle = c.name || c.title || '';
  const title = escapeHtml(rawTitle);
  /* A byline stands after the name, or under it; a description that only repeats it is left out. */
  const byline = c.byline && !c.bylineBelow ? `<span style="font-weight:600;color:#4b5563;">${bylineHtml(c.byline, c.bylineLogo)}</span>` : '';
  const bylineRow =
    c.byline && c.bylineBelow
      ? `<div style="margin-top:2px;font-size:13px;font-weight:600;color:#4b5563;">${escapeHtml(c.byline)}</div>${electedHtml(c.bylineElected, c.bylineLogo)}`
      : '';
  /* An independent's description is the byline and the row of their list, in one sentence. */
  const desc =
    c.description && c.description !== c.byline && !c.bylineElected
      ? `<div style="color:#4b5563;font-size:13px;margin-top:10px;line-height:1.5;">${escapeHtml(keepDatesWhole(c.description))}</div>`
      : '';
  const comment = c.comment
    ? `<div style="color:#4b5563;font-size:13px;font-style:italic;margin-top:8px;line-height:1.5;">${escapeHtml(keepDatesWhole(c.comment))}</div>`
    : '';

  /* Only people we have a portrait of get one — no initials fallback, so the tooltip
     for the many people without a photo keeps its original shape. */
  const portrait = c.photo
    ? `<img src="${escapeHtml(c.photo)}" alt="" aria-hidden="true" style="width:72px;height:72px;border-radius:50%;object-fit:cover;object-position:center 30%;flex:0 0 auto;background:#f4f5f7;" />`
    : '';

  /* A badged bar's status stands at the right of the role, apart from it,
     in lowercase as the data writes it („независима от 08.02.2024 г.“). */
  const status = c.status ? `<span style="white-space:nowrap;">${escapeHtml(c.status)}</span>` : '';
  const groupText = status
    ? `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:15px;font-weight:700;color:#4b5563;"><span>${escapeHtml(c.group)}</span>${status}</div>`
    : c.groupRows
      ? `<div style="font-size:15px;font-weight:600;color:#0f1115;">${escapeHtml(c.groupRows[0])}</div><div style="margin-top:2px;font-size:15px;font-weight:700;color:#0f1115;">${escapeHtml(c.groupRows[1])}</div>`
      : `<div style="font-size:15px;font-weight:700;color:#4b5563;">${escapeHtml(c.group)}</div>${(c.groupRenamed ?? [])
          .map((line) => `<div style="margin-top:2px;font-size:13px;font-weight:500;color:#4b5563;">${escapeHtml(line)}</div>`)
          .join('')}`;
  const groupLine = !c.group || c.group === rawTitle ? '' : `<div style="margin-bottom:8px;">${groupText}</div>`;

  /* The dates of the tenure stay on one line: where the length of it does not
     fit beside them, it goes under them, rather than „— 22 април 2026 г.“
     falling to a line of its own. */
  return `<div style="font-family:'Sofia Sans',sans-serif;max-width:${tooltipMaxWidth(c.election)}px;min-width:220px;border-left:4px solid ${fill};padding:14px 16px;white-space:normal;word-wrap:break-word;">
    ${groupLine}
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
      ${portrait}
      <div style="font-size:16px;font-weight:700;color:#0f1115;line-height:1.25;">${title}${byline}${bylineRow}</div>
    </div>
    <div style="height:1px;background:#f4f5f7;margin-bottom:10px;"></div>
    <div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px;">
      <div style="font-size:13px;font-weight:600;color:#1f2937;white-space:nowrap;">${fromTxt} — ${toTxt}</div>
      <div style="font-size:13px;color:#4b5563;white-space:nowrap;">${diff}</div>
    </div>
    ${councilSeatsHtml(c.seats)}${partiesHtml(c.parties)}${electionHtml(c.election, c.chart === 'gantt' && c.id?.startsWith('committee|') ? c.title : undefined)}${desc}${comment}
  </div>`;
}

/** The parties of someone who ran a municipal company, a line each, with what they were in it. */
export function partiesHtml(ties: readonly PartyTie[] | undefined): string {
  if (!ties?.length) return '';
  /* The party's logo before its name, where there is one: sized here, as the
     byline's is, so that the tooltip is measured right before the file comes. */
  const lines = ties.map(({ party, roles }) => {
    const logo = partyLogoByName(party);
    /* No alternative text: the name follows. */
    const mark = logo ? logoHtml({ ...logoAtHeight(logo, 16), name: '' }, '-2px 6px 0 0') : '';
    return `<div style="font-size:13px;line-height:1.45;color:#4b5563;margin-top:4px;">${mark}<b style="color:#0f1115;">${escapeHtml(party)}</b> – ${escapeHtml(roles.join('; '))}</div>`;
  });
  return `<div style="margin-top:10px;">${lines.join('')}</div>`;
}

/**
 * The council behind a bar of its largest group, as the tooltip shows it: the
 * whole council as one strip, a block a group, with a tick at half, then the
 * groups and their seats.
 * The detail card draws the same from the same rows (`seatRows`). The tooltip
 * is raw html, outside Angular's style scoping, so it takes the global
 * `.council-seat*` classes of styles.scss. Empty for a bar without seats.
 */
export function councilSeatsHtml(seats: readonly SeatGroup[] | undefined): string {
  const rows = seatRows(seats ?? []);
  if (!rows.length) return '';
  const total = totalSeats(rows);
  const blocks = rows
    .map((row) => `<span class="council-seat" style="width:${(row.share * 100).toFixed(3)}%;background:${escapeHtml(row.color)};"></span>`)
    .join('');
  const list = rows
    .map(
      (row) =>
        `<li class="council-seat-row"><span class="council-seat-dot" style="background:${escapeHtml(row.color)};"></span><span class="council-seat-name">${escapeHtml(row.name)}</span><span class="council-seat-count">${row.count}</span></li>`
    )
    .join('');
  return `<div class="council-seats">
      <div class="council-seats-head"><span>Групи · ${total} места</span><span>мнозинство ${majorityOf(total)}</span></div>
      <div class="council-seat-strip"><div class="council-seat-bar">${blocks}</div><span class="council-seat-half"></span></div>
      <ul class="council-seat-list">${list}</ul>
    </div>`;
}

/* A tooltip with a roll call is wider: its two columns of groups keep each
   name on one line (`.vote-tally-party`), and „ПП–ДБ–Спаси София“ on both
   sides takes about 430px of them. */
export function tooltipMaxWidth(election: ElectionCard | undefined): number {
  return election?.sides.length ? 480 : 420;
}

/** Who elected them, as the tooltip sums it up: the council's decision and,
    where its roll call is published, the vote as a strip by side, with a tick
    at half of the seats, and under it a box a side, „за“ beside the rest, each
    listing the groups that voted so, a group a line, with no rule between the
    sides. The names are the card's. The tooltip
    is raw html, outside Angular's style scoping, so it takes the global
    `.vote-tally*` classes of styles.scss. Empty for a bar without an election.

    Of a post in a committee, `elected` is whose it is (the three names): the
    head says that this decision elected them, „Избрана с Решение № 4 от
    08.02.2024 г.“, and under it the decision's first note, that the council
    voted on all the committees at once, so that the votes shown are read as
    the ones that elected the person, and not as cast for them alone. */
export function electionHtml(election: ElectionCard | undefined, elected?: string): string {
  if (!election) return '';
  const { decision, sides, onBoard, notes } = election;
  const line = (text: string) => `<div style="color:#4b5563;font-size:13px;line-height:1.5;">${text}</div>`;
  const headText = elected ? `Избран${isWoman(elected) ? 'а' : ''} с ${decision}` : `Избор · ${decision}`;
  const head = decision ? `<div style="font-size:14px;font-weight:700;color:#0f1115;">${escapeHtml(keepDatesWhole(headText))}</div>` : '';
  const together = elected && decision && sides.length && notes[0] ? line(escapeHtml(keepDatesWhole(notes[0]))) : '';
  const total = sides.reduce((sum, side) => sum + side.count, 0);
  const shade = (side: VoteSide) => `background:${VOTE_SIDE_COLORS[side.vote]};`;
  const blocks = sides.map((side) => `<span class="council-seat" style="width:${((side.count / total) * 100).toFixed(3)}%;${shade(side)}"></span>`).join('');
  const cells = sides.map((side) => {
    const groups = side.parties
      .map(
        (p) =>
          `<li class="vote-tally-row"><span class="vote-tally-dot" style="background:${escapeHtml(p.color)};"></span><span class="vote-tally-party">${escapeHtml(p.party)}</span><b class="vote-tally-count">${p.people.length}<span class="vote-tally-of">/${p.of}</span></b></li>`
      )
      .join('');
    return `<div class="vote-tally-side"><div class="vote-tally-head" style="color:${VOTE_SIDE_INK[side.vote]};"><b>${side.count}</b> ${escapeHtml(side.vote.toLowerCase())}</div><ul class="vote-tally-list">${groups}</ul></div>`;
  });
  /* The first side, „за“ wherever someone voted so, has the left column and
     the rest share the right one, which keeps the tooltip short: the sides
     after the first are mostly a line or two each. */
  const rows = sides.length
    ? `<div class="vote-tally">
      <div class="council-seat-strip"><div class="council-seat-bar">${blocks}</div><span class="council-seat-half"></span></div>
      <div class="vote-tally-sides"><div class="vote-tally-column">${cells[0]}</div><div class="vote-tally-column">${cells.slice(1).join('')}</div></div>
    </div>`
    : '';
  const why = !decision
    ? notes[0]
      ? line(escapeHtml(keepDatesWhole(notes[0])))
      : ''
    : onBoard
      ? line('Гласувано е за целия Съвет, който сам избира директора си.')
      : '';
  const none = decision && !sides.length ? line('Няма публикувано поименно гласуване.') : '';
  const body = head + together + why + rows + none;
  return body ? `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #f4f5f7;">${body}</div>` : '';
}

export const ROW_SEPARATORS_SERIES_ID = 'row-separators';
const ROW_SEPARATOR_COLOR = '#e2e8f0';

/**
 * A line across the roles' grid above each row and under the last, none between
 * the lanes of one row. Drawn here and not as the category axis' split lines:
 * ECharts adds one more of those a lane under the last row's first, inside it.
 * Each lane draws its own edges — the top of a row's first lane, the bottom of
 * its last — so the roles slider, which filters out the lanes it scrolls past,
 * keeps the edges of the lanes in view.
 * @param isGroupStart Per lane, whether it is a row's first.
 * @param xAxisIndex A hidden value axis of the roles' grid that no dataZoom
 *   drives: on the time axis the zoom would filter the separators out, having
 *   no date of their own to keep them by.
 */
export function buildRowSeparators(isGroupStart: readonly boolean[], xAxisIndex = 0) {
  const lanes = isGroupStart.length;
  const data = isGroupStart.flatMap((start, lane) => {
    const end = lane === lanes - 1 || isGroupStart[lane + 1];
    return start || end ? [[lane, start ? 1 : 0, end ? 1 : 0, 0]] : [];
  });
  return {
    type: 'custom',
    id: ROW_SEPARATORS_SERIES_ID,
    xAxisIndex,
    yAxisIndex: 0,
    silent: true,
    z: 0,
    /* Lane, then the top and bottom flags; x reads a constant 0. */
    encode: { y: 0, x: 3 },
    data,
    renderItem: (params: any, api: any) => {
      const centre = api.coord([0, api.value(0)])[1];
      const half = api.size([0, 1])[1] / 2;
      const { x, width } = params.coordSys;
      /* The axis runs downwards: a lane's top is above its centre. */
      const edges = [api.value(1) ? centre - half : null, api.value(2) ? centre + half : null].filter((y): y is number => y !== null);
      return {
        type: 'group',
        children: edges.map((y) => {
          const crisp = Math.round(y) + 0.5;
          return {
            type: 'line',
            shape: { x1: x, y1: crisp, x2: x + width, y2: crisp },
            style: { stroke: ROW_SEPARATOR_COLOR, lineWidth: 1 },
          };
        }),
      };
    },
  };
}
