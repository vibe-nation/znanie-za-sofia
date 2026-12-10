/* ECharts keeps a series' markLine model in a private store on the series
   and reads it back through this static — the only way from a series to the
   data list behind its mark lines, and so to their zrender elements. The
   module is part of the same build as `echarts/components` (the markLine
   install imports it), but ships no types of its own. */
declare module 'echarts/lib/component/marker/MarkerModel.js' {
  import type { SeriesData, SeriesModel } from 'echarts/types/dist/shared';

  interface MarkerModel {
    getData(): SeriesData | undefined;
  }

  const MarkerModel: {
    getMarkerModelFromSeries(series: SeriesModel, type: 'markLine' | 'markPoint' | 'markArea'): MarkerModel | null | undefined;
  };

  export default MarkerModel;
}
