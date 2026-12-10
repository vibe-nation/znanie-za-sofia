import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart } from 'echarts/charts';
import { GridComponent, MarkLineComponent } from 'echarts/components';
import MarkerModel from 'echarts/lib/component/marker/MarkerModel.js';
import { EVENT_LINE_SERIES_ID } from './chart';
import { resizeKeepingHover, resnapLinesOnHoverEnd } from './hover-state';
import { buildMarkLine } from './series';
import { paintEventLineData } from './utils';

echarts.use([GridComponent, MarkLineComponent, CanvasRenderer, LineChart]);

/* One line, width 1 unless its style says otherwise, on a real chart, driven
   the way the page drives it: real mouse moves through zrender, and the
   `setOption` a click sends. */
function mountLine(style = 'event') {
  const host = document.createElement('div');
  host.style.cssText = 'width:800px;height:300px;';
  document.body.appendChild(host);
  const chart = echarts.init(host, null, { renderer: 'canvas', width: 800, height: 300 });
  const line = buildMarkLine([{ name: 'A', date: '2010-05-01', style }], false, 0, 0, 'Събития', EVENT_LINE_SERIES_ID, undefined, '');
  const data = line.markLine.data;
  chart.setOption({
    animation: false,
    xAxis: { type: 'time', min: '2000-01-01', max: '2020-01-01' }, // a lone mark line gives a time axis no extent
    yAxis: { type: 'category', data: ['Президент'] },
    series: [line],
  });
  const zr = chart.getZr();
  const series = (chart as any).getModel().getSeries()[0];
  const path = (): any => {
    const marker: any = MarkerModel.getMarkerModelFromSeries(series, 'markLine');
    return marker.getData().getItemGraphicEl(0).childOfName('line');
  };
  /* One animation frame: ECharts applies a hover change on the `frame` event
     and zrender paints right after it, which a bare `zr.flush()` skips. */
  const frame = () => (zr as any).animation.update();
  const moveTo = (zrX: number, zrY: number) => {
    zr.handler.dispatch('mousemove', { zrX, zrY } as any);
    frame();
  };
  const repaint = (selected: string | null) => {
    chart.setOption({ series: [{ id: EVENT_LINE_SERIES_ID, markLine: { data: paintEventLineData(data, selected).lines } }] });
    frame();
  };
  const dispose = () => {
    chart.dispose();
    host.remove();
  };
  return { chart, dispose, path, moveTo, repaint, frame };
}

describe('resnapLinesOnHoverEnd', () => {
  /* Width 2, on the whole pixel, against the hover's 3 on the half one. A
     width-1 line would pass without the fix: both of its widths are odd. */
  it('puts a line rendered under the cursor back on its pixels when the cursor leaves', () => {
    const { chart, dispose, path, moveTo, repaint, frame } = mountLine('accent');
    try {
      resnapLinesOnHoverEnd(chart);
      frame();
      const restX = path().path.data[1];
      const x = path().shape.x1;

      moveTo(x, 150);
      repaint('A'); // the click that selects it
      repaint(null); // the second click, which closes it with the cursor still there
      expect(path().path.data[1]).not.toBe(restX);

      moveTo(x + 100, 150);
      expect(path().style.lineWidth).toBe(2);
      expect(path().path.data[1]).toBe(restX);
    } finally {
      dispose();
    }
  });
});

describe('a selected line under the cursor', () => {
  it('keeps its width through a hover, and gives it up when deselected', () => {
    const { dispose, path, moveTo, repaint, frame } = mountLine();
    try {
      frame();
      const x = path().shape.x1;
      repaint('A');
      moveTo(x, 150);
      expect(path().style.lineWidth).toBe(4);

      moveTo(x + 100, 150);
      expect(path().style.lineWidth).toBe(4);

      repaint(null);
      moveTo(x, 150);
      expect(path().style.lineWidth).toBe(3);
    } finally {
      dispose();
    }
  });
});

describe('resizeKeepingHover', () => {
  it('ends the hover of a line the cursor was on through a resize', () => {
    const { chart, dispose, path, moveTo, frame } = mountLine();
    try {
      frame();
      const x = path().shape.x1;

      moveTo(x, 150);
      expect(path().style.lineWidth).toBe(3);

      resizeKeepingHover(chart);
      frame();

      moveTo(x + 100, 150);
      expect(path().style.lineWidth).toBe(1);
      expect(path().hoverState).toBe(0);
    } finally {
      dispose();
    }
  });
});
