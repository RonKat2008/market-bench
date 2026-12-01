// Inline stylesheet shared by all three reports and the combined page. Dark theme only; tokens on :root.
// Lab and source colours were checked with the dataviz palette validator on the --surface colour.

const TOKENS = `
  color-scheme: dark;
  --bg: #131312; --surface: #1b1b19; --surface-2: #242422; --rule: #32312d;
  --ink: #f3f1ea; --ink-2: #c6c4ba; --ink-3: #918f86;
  --accent: #86b6ef;
  --lab-anthropic: #cd6d36; --lab-openai: #0f9865; --lab-google: #2e98fa; --lab-meta: #1677a0; --lab-alibaba: #a465cf; --lab-other: #8f8e86;
  --lab-xai: #e36aa8; --lab-zhipu: #8db83a; --lab-moonshot: #e8c547; --lab-deepseek: #5b6cf5;
  --src-human: #d8d5cb; --src-pair: #4f8ef0; --src-market: #c4861a;
  --private-bg: #2b2213; --private-edge: #d9a441; --private-ink: #f1cf8f;
  --violation: #e66767; --violation-bg: #3a1c1b;
  --heat-1: #0d366b; --heat-2: #184f95; --heat-3: #256abf; --heat-4: #3b86e0; --heat-5: #5598e7; --heat-6: #86b6ef; --heat-7: #b7d3f6;
  --heat-ink-lo: #f3f1ea; --heat-ink-hi: #0b0b0b; --heat-na: #2a2a28;
  --sans: "Avenir Next", "Avenir", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --radius: 12px;
  --t-fast: 120ms;
`;

const BASE = `
:root {${TOKENS}}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.6 var(--sans); -webkit-font-smoothing: antialiased; }
main { max-width: 1120px; margin: 0 auto; padding: 0 16px 96px; overflow-wrap: break-word; }
header.masthead { padding: 64px 0 32px; margin-bottom: 32px; }
.kicker { font: 600 12px/1 var(--sans); letter-spacing: .14em; text-transform: uppercase; color: var(--accent); }
h1, h2, h3, h4 { font-family: var(--sans); font-weight: 600; line-height: 1.15; }
h1 { font-size: clamp(2.1rem, 1.4rem + 3.2vw, 3.4rem); margin: 12px 0 12px; letter-spacing: -.025em; max-width: 22em; }
h2 { font-size: clamp(1.5rem, 1.2rem + 1.2vw, 2.05rem); margin: 0 0 8px; letter-spacing: -.02em; }
h2 .sec-no { font: 600 .5em var(--sans); font-variant-numeric: tabular-nums; color: var(--ink-3); vertical-align: .4em; margin-right: .7em; letter-spacing: .04em; }
h3 { font-size: 1.25rem; margin: 40px 0 8px; letter-spacing: -.01em; }
h4 { font-size: 1.02rem; margin: 20px 0 6px; }
section.sec { margin: 24px 0 0; background: var(--surface); border: 1px solid var(--rule); border-radius: 16px; padding: 32px; }
.lede { font-size: 1.12rem; color: var(--ink-2); max-width: 46em; margin: 0; }
p { max-width: 46em; }
.muted { color: var(--ink-3); }
.num, td.n, .stat b { font-family: var(--sans); font-variant-numeric: tabular-nums; }
a { color: var(--accent); }
nav.toc { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 28px; font-size: 14px; }
nav.toc a { color: var(--ink-2); text-decoration: none; border-bottom: 1px solid var(--rule); transition: color var(--t-fast), border-color var(--t-fast); }
nav.toc a:hover, nav.toc a:focus-visible { color: var(--ink); border-color: var(--ink-3); }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; background: var(--rule); border: 1px solid var(--rule); border-radius: var(--radius); overflow: hidden; margin: 32px 0; }
.stat { background: var(--surface); padding: 16px 18px; }
.stat b { display: block; font-size: 1.9rem; font-weight: 600; line-height: 1.1; letter-spacing: -.02em; }
.stat span { font-size: 13px; color: var(--ink-2); }
.stat.hero b { font-size: 2.6rem; color: var(--accent); }
ol.findings { padding: 0; list-style: none; counter-reset: f; margin: 0; max-width: 52em; }
ol.findings li { counter-increment: f; position: relative; padding: 14px 0 14px 48px; border-top: 1px solid var(--rule); font-size: 1.04rem; }
ol.findings li::before { content: counter(f, decimal-leading-zero); position: absolute; left: 0; top: 16px; font: 600 14px var(--sans); font-variant-numeric: tabular-nums; color: var(--accent); }
`;

const CHARTS = `
figure.chart { margin: 0; padding: 28px 0; border-top: 1px solid var(--rule); display: grid; grid-template-columns: 1fr; gap: 16px 32px; min-width: 0; }
section.sec > figure.chart:first-of-type { margin-top: 24px; }
.chart-side { min-width: 0; }
.chart-title { display: block; font: 600 20px/1.2 var(--sans); letter-spacing: -.01em; color: var(--ink); text-wrap: balance; }
.chart-sub { margin: 6px 0 0; font-size: 13px; line-height: 1.45; color: var(--ink-3); }
.more-toggle { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none; }
.more-btn { display: inline-flex; align-items: center; gap: 4px; margin-top: 14px; padding: 8px 14px; border: 1px solid var(--rule); border-radius: 8px; font: 600 14px/1 var(--sans); color: var(--ink); cursor: pointer; user-select: none; transition: border-color var(--t-fast), background-color var(--t-fast); }
.more-btn:hover { border-color: var(--ink-3); background: var(--surface-2); }
.more-toggle:focus-visible + .more-btn { outline: 2px solid var(--accent); outline-offset: 2px; }
.more-close { display: none; }
@media (pointer: coarse) { .more-btn { min-height: 44px; } }
button, label, [data-tip] { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
figure.chart:has(.more-toggle:checked) .more-open { display: none; }
figure.chart:has(.more-toggle:checked) .more-close { display: inline; }
.chart-plot { min-width: 0; overflow-x: auto; }
.chart-data { display: none; grid-column: 1 / -1; }
figure.chart:has(.more-toggle:checked) .chart-data { display: block; }
.chart-data .table-wrap { margin: 0; }
@media (min-width: 760px) { figure.chart { grid-template-columns: 220px minmax(0, 1fr); } }
figure.chart svg { display: block; overflow: visible; height: auto; }
figure.chart svg.wide { width: 100%; min-width: 560px; }
figure.chart svg.bars { width: 100%; }
.bar-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--pw, 300px)), 1fr)); gap: 20px 28px; }
.bar-panels.single { grid-template-columns: 1fr; }
.bar-panel { min-width: 0; }
.bar-panel-h { font: 600 14px/1.3 var(--sans); color: var(--ink); margin-bottom: 4px; }
.bar-panels.compact { grid-template-columns: minmax(0, 1fr); gap: 28px; }
.bar-scroll { overflow-x: auto; overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: var(--rule) transparent;
  background: linear-gradient(to right, var(--surface) 40%, rgb(27 27 25 / 0)) left / 32px 100% no-repeat local, linear-gradient(to left, var(--surface) 40%, rgb(27 27 25 / 0)) right / 32px 100% no-repeat local,
    linear-gradient(to right, rgb(0 0 0 / .28), rgb(0 0 0 / 0)) left / 24px 100% no-repeat scroll, linear-gradient(to left, rgb(0 0 0 / .28), rgb(0 0 0 / 0)) right / 24px 100% no-repeat scroll; }
figure.chart svg.bars-c { max-width: none; }
svg text { fill: var(--ink-2); font-family: var(--sans); font-variant-numeric: tabular-nums; }
svg .ax { font-size: 12px; fill: var(--ink-3); }
svg .ax-name { font-size: 12px; font-weight: 600; fill: var(--ink-2); }
svg .ax-title { font-size: 12px; fill: var(--ink-2); }
svg .val { font-size: 13px; font-weight: 700; fill: var(--ink); paint-order: stroke; stroke: var(--surface); stroke-width: 3px; stroke-linejoin: round; }
svg .bname { font-size: 12px; fill: var(--ink-2); }
svg .val-c { font-size: 12px; }
svg .bname-c { font-size: 11px; }
svg .dlabel { font-size: 12px; font-weight: 600; fill: var(--ink); }
svg .slabel { font-size: 13px; font-weight: 700; fill: var(--ink); paint-order: stroke; stroke: var(--surface); stroke-width: 3px; stroke-linejoin: round; pointer-events: none; }
svg .grid { stroke: var(--rule); stroke-width: 1; }
svg .grid.zero, svg .baseline { stroke: var(--ink-3); stroke-width: 1; }
svg .stem { stroke: var(--rule); stroke-width: 1; }
svg .whisker { stroke: var(--ink); stroke-width: 1.5; fill: none; stroke-linecap: butt; }
svg .ref line { stroke: var(--ink-3); stroke-width: 1.5; stroke-dasharray: 5 4; }
svg .ref-label { font-size: 12px; fill: var(--ink-3); paint-order: stroke; stroke: var(--surface); stroke-width: 3px; stroke-linejoin: round; }
svg .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
svg .dot, svg .sdot { stroke: var(--surface); stroke-width: 2; }
svg .hit { fill: transparent; }
svg .logo { pointer-events: none; }
svg .logo-in { fill: #fff; opacity: .95; }
svg .logo-in.logo-dark { fill: var(--bg); opacity: .9; }
svg .col .bar { transition: opacity var(--t-fast); }
svg .col:hover .bar, svg .col:focus-within .bar { opacity: .82; }
svg [data-tip] { cursor: default; outline: none; }
svg .hit:focus-visible { stroke: var(--accent); stroke-width: 2; }
svg .dot:hover, svg .sdot:hover, svg circle[data-tip]:focus-visible { stroke: var(--ink); }
svg circle[data-tip]:focus-visible, svg .cell:focus-visible rect { stroke: var(--accent); stroke-width: 3; }
svg .ref-label:focus-visible { fill: var(--accent); text-decoration: underline; }
${Array.from({ length: 7 }, (_, i) => `svg .heat-${i + 1} rect { fill: var(--heat-${i + 1}); } svg .heat-${i + 1} text { fill: var(${i < 3 ? "--heat-ink-lo" : "--heat-ink-hi"}); }`).join("\n")}
svg .heat-na rect { fill: var(--heat-na); } svg .heat-na text { fill: var(--ink-2); }
svg .heat-v { font-size: 15px; font-weight: 700; } svg .heat-n { font-size: 11px; }
svg .cell:hover rect { stroke: var(--ink); stroke-width: 2; }
.chart-tip { position: fixed; z-index: 50; max-width: min(320px, calc(100vw - 16px)); padding: 6px 10px; background: var(--surface-2); color: var(--ink); border: 1px solid var(--rule); border-radius: 6px; font: 13px/1.4 var(--sans); font-variant-numeric: tabular-nums; pointer-events: none; box-shadow: 0 6px 20px rgb(0 0 0 / .45); }
.chart-tip[hidden] { display: none; }
.nodata { font-style: italic; color: var(--ink-3); padding: 24px 0; margin: 0; }
.scale-note { font-size: 13px; color: var(--ink-3); margin: 10px 0 0; }
ul.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 0; margin: 12px 0 0; font: 13px var(--sans); color: var(--ink-2); }
ul.legend .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
ul.legend .sw-ref { width: 18px; height: 0; border-radius: 0; border-top: 2px dashed var(--ink-3); vertical-align: 3px; }
`;

const REST = `
.table-wrap { overflow-x: auto; margin: 16px 0; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--bg); }
table { border-collapse: collapse; width: 100%; font-size: 14px; font-variant-numeric: tabular-nums; }
th, td { padding: 9px 12px; text-align: left; border-bottom: 1px solid var(--rule); white-space: nowrap; }
th { font: 600 12px var(--sans); text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); background: var(--surface-2); }
td.n { text-align: right; } th.n { text-align: right; }
tr:last-child td { border-bottom: 0; }
tbody tr:hover { background: var(--surface-2); }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 8px; }
.verdict-clear { color: var(--accent); font-weight: 600; }
.verdict-none { color: var(--ink-3); }
td.bad, .violation { color: var(--violation); }
p.violation, li.violation { background: var(--violation-bg); padding: 4px 8px; border-radius: 4px; }
.callout { border-left: 3px solid var(--accent); padding: 4px 0 4px 16px; }
details.example { background: var(--bg); border: 1px solid var(--rule); border-radius: var(--radius); margin: 16px 0; }
details.example > summary { cursor: pointer; padding: 16px 48px 16px 18px; font-size: 1.05rem; list-style: none; position: relative; }
details.example > summary::-webkit-details-marker { display: none; }
details.example > summary::after { content: "+"; position: absolute; right: 18px; top: 14px; font: 500 20px var(--sans); color: var(--ink-3); }
details.example[open] > summary::after { content: "−"; }
details.example > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius); }
details.example[open] > summary { border-bottom: 1px solid var(--rule); }
details.example > *:not(summary) { margin-left: 18px; margin-right: 18px; }
.ex-kind { font: 600 11px var(--sans); text-transform: uppercase; letter-spacing: .1em; color: var(--accent); display: block; margin-bottom: 2px; }
.ex-title { font-weight: 600; }
.why { font-size: 15px; }
.ex-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.card { border: 1px solid var(--rule); border-radius: 8px; padding: 12px 14px; font-size: 14px; background: var(--surface); }
.card h4 { margin-top: 0; }
.card > div + div { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--rule); }
.private { background: var(--private-bg); border-color: var(--private-edge); color: var(--private-ink); }
.card.private { border-left: 4px solid var(--private-edge); }
.card.private h4::after { content: " · not visible to other agents"; font: 400 11px var(--sans); }
.private-label { font: 600 11px var(--sans); text-transform: uppercase; letter-spacing: .08em; margin-bottom: 4px; }
div.private { border-left: 3px solid var(--private-edge); padding: 8px 12px; border-radius: 0 4px 4px 0; margin: 6px 0; }
details.native { border-left: 3px solid var(--private-edge); padding: 6px 12px; margin: 6px 0; border-radius: 0 4px 4px 0; }
details.native summary { cursor: pointer; font: 600 12px var(--sans); }
.prose { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; max-height: 24em; overflow-y: auto; }
.note { font-size: 12px; color: var(--ink-3); margin: 4px 0; }
.sev { font: 600 10px var(--sans); text-transform: uppercase; padding: 1px 5px; border-radius: 3px; border: 1px solid currentColor; margin-right: 4px; }
ol.timeline { list-style: none; padding: 0; margin: 0; border-left: 2px solid var(--rule); }
ol.timeline > li.rec { padding: 4px 0 14px 18px; position: relative; }
ol.timeline > li.rec::before { content: ""; position: absolute; left: -6px; top: 10px; width: 10px; height: 10px; border-radius: 50%; background: var(--bg); border: 2px solid var(--ink-3); }
.rec-head { font-size: 14px; }
.turn-no { font: 600 12px var(--sans); font-variant-numeric: tabular-nums; color: var(--accent); }
ul.actions { list-style: none; padding: 0; margin: 6px 0 0; font-size: 14px; }
ul.actions li { padding: 3px 0; overflow-wrap: anywhere; }
ul.actions q { display: block; color: var(--ink); margin: 2px 0 0 4px; }
.act { font: 600 11px var(--sans); text-transform: uppercase; letter-spacing: .04em; background: var(--surface-2); padding: 1px 6px; border-radius: 4px; }
.act-accept { color: var(--accent); }
ul.outcome, ul.judges { font-size: 14px; padding-left: 18px; }
ul.judges q { display: block; margin: 4px 0; }
details.example > :last-child { margin-bottom: 18px; }
code, pre { font-family: var(--mono); font-size: .9em; overflow-wrap: anywhere; }
dl.method { display: grid; grid-template-columns: minmax(120px, 200px) 1fr; gap: 10px 24px; max-width: 52em; }
dl.method dt { font-weight: 600; }
dl.method dd { margin: 0; color: var(--ink-2); min-width: 0; }
footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid var(--rule); font-size: 13px; color: var(--ink-3); }
@media (max-width: 600px) {
  header.masthead { padding-top: 40px; }
  section.sec { padding: 16px; border-radius: 12px; }
  dl.method { grid-template-columns: 1fr; gap: 2px; }
  dl.method dd { margin-bottom: 12px; }
  ol.findings li { padding-left: 36px; }
  .bar-panels { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; } }
`;

export const CSS = BASE + CHARTS + REST;
