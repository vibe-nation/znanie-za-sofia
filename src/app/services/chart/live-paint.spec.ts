import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { CustomChart, LineChart } from 'echarts/charts';
import { GridComponent, MarkLineComponent } from 'echarts/components';
import { buildEventLineEcho, buildGanttChart, buildMarkLine } from './series';
import { MARK_LINE_EMPHASIS_WIDTH, paintEventLineData } from './utils';
import { EVENT_LINE_ECHO_SERIES_ID, EVENT_LINE_SERIES_ID, ROLES_SERIES_ID } from './chart';
import { echoOfEventLine, flashLine, setEchoLit, twinOfEventLine } from './live-paint';
import MarkerModel from 'echarts/lib/component/marker/MarkerModel.js';

echarts.use([GridComponent, MarkLineComponent, CanvasRenderer, CustomChart, LineChart]);

/* A real chart on a real canvas: the paint reaches into the zrender elements
   ECharts built from the series, and nothing short of ECharts itself builds
   them the same way. */
function mountChart(series: any[]) {
  const host = document.createElement('div');
  host.style.cssText = 'width:800px;height:300px;';
  document.body.appendChild(host);
  const chart = echarts.init(host, null, { renderer: 'canvas', width: 800, height: 300 });
  chart.setOption({ animation: false, xAxis: { type: 'time' }, yAxis: { type: 'category', data: ['Президент'] }, series });
  return {
    chart,
    dispose: () => {
      chart.dispose();
      host.remove();
    },
  };
}

/* Two office-holders: one ends in the past, one runs into the future, so the
   second bar has both a past and a future half. */
const groups = () => [
  {
    name: 'Президент',
    items: [
      { name: 'Иван', value: ['2000-01-01', '2004-01-01'] },
      { name: 'Петър', value: ['2004-01-01', '2040-01-01'] },
    ],
  },
];

describe('flashLine', () => {
  /* Two accent lines at rest, faded to 0.4 as an idle chart's lines can be;
     the bars give the time axis its extent — a chart of mark lines alone
     draws none of them. */
  function mountLines() {
    const items = [
      { name: 'A', date: '2001-05-01', style: 'accent' },
      { name: 'B', date: '2002-05-01', style: 'accent' },
    ];
    const line = buildMarkLine(items, false, 0, 0, 'Публикации', EVENT_LINE_SERIES_ID, undefined, '');
    const paint = paintEventLineData(line.markLine.data, null, new Set(), 0.4);
    const mounted = mountChart([{ ...line, markLine: { ...line.markLine, data: paint.lines } }, buildGanttChart(groups(), 0, 1, ROLES_SERIES_ID)]);
    const lineEl = (name: string): any => {
      const series = (mounted.chart as any)
        .getModel()
        .getSeries()
        .find((s: any) => s.id === EVENT_LINE_SERIES_ID);
      const data = MarkerModel.getMarkerModelFromSeries(series, 'markLine')!.getData()!;
      for (let i = 0; i < data.count(); i++) if (data.getName(i) === name) return (data.getItemGraphicEl(i) as any).childOfName('line');
      return null;
    };
    /* The glow band drawn beside the line, in the line's own group. */
    const haloOf = (name: string): any => lineEl(name)?.parent?.childOfName('closed-flash-halo') ?? null;
    return { ...mounted, lineEl, haloOf };
  }

  it('lights the named line with a wide glow band in its own colour at full opacity, and the stop puts it back at rest', () => {
    const { chart, dispose, lineEl, haloOf } = mountLines();
    try {
      const flash = flashLine(chart, 'B');
      expect(flash).not.toBeNull();
      expect(haloOf('B').style.stroke).toBe('#0000FF');
      expect(haloOf('B').style.lineWidth).toBeGreaterThan(lineEl('B').style.lineWidth * 4);
      expect(haloOf('B').silent).toBeTrue();
      expect(haloOf('A')).toBeNull();
      expect(lineEl('B').style.opacity).toBe(1);
      expect(lineEl('B').animators.length).toBeGreaterThan(0);
      expect(lineEl('A').animators.length).toBe(0);

      flash!.stop();
      expect(lineEl('B').animators.length).toBe(0);
      expect(haloOf('B')).toBeNull();
      expect(lineEl('B').style.opacity).toBeCloseTo(0.4);
      expect(flashLine(chart, 'nope')).toBeNull();
    } finally {
      dispose();
    }
  });

  /* A side panel closing resizes the chart about 400 ms after the close that
     started the glow, and the re-render stops every animation on the line:
     the page has to tell a cut glow from a finished one and light it again. */
  it('reports a glow a resize cut short as cut, and one stopped by hand as not', () => {
    const { chart, dispose, haloOf } = mountLines();
    try {
      const flash = flashLine(chart, 'B')!;
      expect(flash.cut()).toBeFalse();
      chart.resize({ width: 700, height: 300 });
      expect(flash.cut()).toBeTrue();
      /* The band stood where the line was: it goes with the cut. */
      expect(haloOf('B')).toBeNull();

      const again = flashLine(chart, 'B')!;
      again.stop();
      expect(again.cut()).toBeFalse();
    } finally {
      dispose();
    }
  });

  /* A zoom also re-renders the line and stops the glow, but no repaint of the
     page follows it; the next one may come minutes later, and a glow lit
     again then would flash a line the reader closed long ago. */
  it('no longer reports a cut glow as cut once it would have faded anyway', () => {
    const { chart, dispose } = mountLines();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
    try {
      const flash = flashLine(chart, 'B')!;
      chart.resize({ width: 700, height: 300 });
      jasmine.clock().tick(2100);
      expect(flash.cut()).toBeTrue();
      jasmine.clock().tick(200);
      expect(flash.cut()).toBeFalse();
    } finally {
      jasmine.clock().uninstall();
      dispose();
    }
  });
});

describe('echoOfEventLine', () => {
  /* The line among the bars and its copy, painted alike as the page paints
     them; the copy's data is in another order, as a grid can leave a line out. */
  it("finds the hovered line's copy by name, and lighting it widens it to full opacity and back", () => {
    const items = [
      { name: 'A', date: '2001-05-01', style: 'accent' },
      { name: 'B', date: '2002-05-01', style: 'accent' },
    ];
    const line = buildMarkLine(items, false, 0, 0, 'Публикации', EVENT_LINE_SERIES_ID, undefined, '');
    const paint = paintEventLineData(line.markLine.data, null, new Set(), 0.4);
    const [, echo] = buildEventLineEcho(0, 0, EVENT_LINE_ECHO_SERIES_ID);
    const { chart, dispose } = mountChart([
      { ...line, markLine: { ...line.markLine, data: paint.lines } },
      { ...echo, markLine: { ...echo.markLine, data: [...paint.lines].reverse() } },
      buildGanttChart(groups(), 0, 1, ROLES_SERIES_ID),
    ]);
    try {
      const copy: any = echoOfEventLine(chart, 1);
      expect(copy).not.toBeNull();
      const path = copy.childOfName('line');
      expect(path.style.opacity).toBeCloseTo(0.4);
      const restWidth = path.style.lineWidth;
      setEchoLit(copy, true);
      expect(path.style.lineWidth).toBe(MARK_LINE_EMPHASIS_WIDTH);
      expect(path.style.opacity).toBe(1);
      expect(path.hoverState).toBe(2);
      setEchoLit(copy, false);
      expect(path.style.lineWidth).toBe(restWidth);
      expect(path.style.opacity).toBeCloseTo(0.4);
      expect(path.hoverState).toBe(0);
      expect(echoOfEventLine(chart, 1)).toBe(copy);
      expect(echoOfEventLine(chart, 0)).not.toBe(copy);
      /* And back: the copy hovered under the lines finds its line among the bars. */
      const twin: any = twinOfEventLine(chart, EVENT_LINE_ECHO_SERIES_ID, 0);
      expect(twin).not.toBeNull();
      expect(twin).toBe(echoOfEventLineSource(chart, 1));
    } finally {
      dispose();
    }
  });
});

/* The line among the bars at `dataIndex`, as zrender holds it. */
function echoOfEventLineSource(chart: any, dataIndex: number): unknown {
  const series = chart
    .getModel()
    .getSeries()
    .find((s: any) => s.id === EVENT_LINE_SERIES_ID);
  return MarkerModel.getMarkerModelFromSeries(series, 'markLine')!.getData()!.getItemGraphicEl(dataIndex);
}
