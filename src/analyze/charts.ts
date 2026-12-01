// Inline SVG charts drawn as strings. The pieces live in ./charts/; this file keeps the old import path working.
export { displayName, legend, modelColor, niceTicks, SEQ_BINS } from "./charts/core.js";
export { barChartCI, type Bar, type BarGroup, type BarOptions } from "./charts/barChartCI.js";
export { barPanels, orderPanels, type BarSpec, type Panel, type PanelBar } from "./charts/bars.js";
export { lineChart } from "./charts/line.js";
export { heatmap, type HeatCell } from "./charts/heatmap.js";
export { dotChart, type DotRow } from "./charts/dot.js";
export { scatterChart, type ScatterOptions, type ScatterPoint, type ScatterRef, type ScatterRefs } from "./charts/scatter.js";
export { CHART_JS } from "./charts/script.js";
