// Inline stylesheet for report.html. Tokens on :root, dark mode via prefers-color-scheme.
// Model colours: validated categorical slots (blue, orange, aqua, violet, magenta) — light and dark steps.

const LIGHT = `
  color-scheme: light;
  --bg: #f7f5f0; --surface: #fcfcfb; --surface-2: #f0eee8; --rule: #dedbd2;
  --ink: #1b1a18; --ink-2: #52514e; --ink-3: #7a7873;
  --accent: #1c5cab;
  --m1: #2a78d6; --m2: #eb6834; --m3: #1baf7a; --m4: #6250d6; --m5: #e87ba4; --m-other: #8a8984;
  --private-bg: #fbf0dc; --private-edge: #b7791f; --private-ink: #6b4510;
  --violation: #d03b3b; --violation-bg: #fbe9e7;
  --heat-1: #cde2fb; --heat-2: #9ec5f4; --heat-3: #6da7ec; --heat-4: #3987e5; --heat-5: #256abf; --heat-6: #184f95; --heat-7: #0d366b;
  --heat-ink-lo: #0b0b0b; --heat-ink-hi: #ffffff; --heat-na: #ebe9e3;
`;

const DARK = `
  color-scheme: dark;
  --bg: #121211; --surface: #1a1a19; --surface-2: #232321; --rule: #34332f;
  --ink: #f0efec; --ink-2: #c3c2b7; --ink-3: #8f8e86;
  --accent: #86b6ef;
  --m1: #3987e5; --m2: #d95926; --m3: #199e70; --m4: #9085e9; --m5: #d55181; --m-other: #8f8e86;
  --private-bg: #2b2213; --private-edge: #d9a441; --private-ink: #f1cf8f;
  --violation: #e66767; --violation-bg: #3a1c1b;
  --heat-1: #0d366b; --heat-2: #184f95; --heat-3: #256abf; --heat-4: #2a78d6; --heat-5: #5598e7; --heat-6: #86b6ef; --heat-7: #b7d3f6;
  --heat-ink-lo: #f0efec; --heat-ink-hi: #0b0b0b; --heat-na: #2a2a28;
`;

export const CSS = `
:root {${LIGHT}
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {${DARK}} }
:root[data-theme="dark"] {${DARK}}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.6 var(--sans); }
main { max-width: 1040px; margin: 0 auto; padding: 0 16px 96px; }
header.masthead { padding: 64px 0 32px; border-bottom: 3px double var(--rule); margin-bottom: 40px; }
.kicker { font: 600 12px/1 var(--sans); letter-spacing: .14em; text-transform: uppercase; color: var(--accent); }
h1, h2, h3, h4 { font-family: var(--serif); font-weight: 600; line-height: 1.15; }
h1 { font-size: clamp(2.2rem, 1.4rem + 3.5vw, 3.6rem); margin: 12px 0 8px; letter-spacing: -.01em; }
h2 { font-size: clamp(1.6rem, 1.2rem + 1.4vw, 2.2rem); margin: 0 0 8px; }
h2 .sec-no { font-family: var(--mono); font-size: .55em; color: var(--ink-3); vertical-align: .35em; margin-right: .6em; }
h3 { font-size: 1.3rem; margin: 40px 0 8px; }
h4 { font-size: 1.02rem; margin: 20px 0 6px; }
section.sec { margin: 72px 0 0; }
.lede { font-family: var(--serif); font-size: 1.2rem; color: var(--ink-2); max-width: 46em; margin: 0; }
p { max-width: 46em; }
.muted { color: var(--ink-3); }
.num, td.n, .stat b { font-family: var(--mono); font-variant-numeric: tabular-nums; }
nav.toc { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 28px; font-size: 14px; }
nav.toc a { color: var(--ink-2); text-decoration: none; border-bottom: 1px solid var(--rule); }
nav.toc a:hover, nav.toc a:focus-visible { color: var(--accent); border-color: var(--accent); }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; background: var(--rule); border: 1px solid var(--rule); margin: 32px 0; }
.stat { background: var(--surface); padding: 16px 18px; }
.stat b { display: block; font-size: 1.9rem; font-weight: 500; line-height: 1.1; }
.stat span { font-size: 13px; color: var(--ink-2); }
.stat.hero b { font-size: 2.6rem; color: var(--accent); }
ol.findings { padding: 0; list-style: none; counter-reset: f; margin: 0; max-width: 52em; }
ol.findings li { counter-increment: f; position: relative; padding: 14px 0 14px 48px; border-top: 1px solid var(--rule); font-family: var(--serif); font-size: 1.08rem; }
ol.findings li::before { content: counter(f, decimal-leading-zero); position: absolute; left: 0; top: 16px; font: 500 14px var(--mono); color: var(--accent); }
figure.chart { margin: 28px 0 8px; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 16px 16px 8px; }
figure.chart figcaption { font: 600 15px/1.3 var(--serif); margin-bottom: 8px; }
figure.chart svg { width: 100%; height: auto; display: block; overflow: visible; }
.chart-scroll { overflow-x: auto; }
.chart-scroll figure.chart { min-width: 560px; }
svg text { fill: var(--ink-2); font-family: var(--sans); }
svg .ax { font-size: 11px; font-family: var(--mono); fill: var(--ink-3); }
svg .ax-title, svg .ax-group { font-size: 12px; fill: var(--ink-2); }
svg .ax-group { font-family: var(--serif); font-size: 14px; font-weight: 600; fill: var(--ink); }
svg .val { font: 11px var(--mono); fill: var(--ink-2); }
svg .dlabel { font: 12px var(--mono); fill: var(--ink); }
svg .grid { stroke: var(--rule); stroke-width: 1; }
svg .grid.zero { stroke: var(--ink-3); }
svg .whisker { stroke: var(--ink); stroke-width: 1.5; }
svg .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
svg .dot { stroke: var(--surface); stroke-width: 2; }
svg .mark:hover rect, svg .mark:hover .dot, svg circle.dot:hover { stroke: var(--ink); stroke-width: 2; }
${Array.from({ length: 7 }, (_, i) => `svg .heat-${i + 1} rect { fill: var(--heat-${i + 1}); } svg .heat-${i + 1} text { fill: var(${i < 3 ? "--heat-ink-lo" : "--heat-ink-hi"}); }`).join("\n")}
svg .heat-na rect { fill: var(--heat-na); } svg .heat-na text { fill: var(--ink-3); }
svg .heat-v { font: 600 15px var(--mono); } svg .heat-n { font: 11px var(--mono); opacity: .85; }
.nodata { font-family: var(--serif); font-style: italic; color: var(--ink-3); padding: 24px 0; margin: 0; }
.scale-note { font-size: 13px; color: var(--ink-3); margin: 4px 0 0; }
ul.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 0; margin: 8px 0 0; font: 12px var(--mono); color: var(--ink-2); }
ul.legend .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.table-wrap { overflow-x: auto; margin: 16px 0; border: 1px solid var(--rule); border-radius: 6px; background: var(--surface); }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--rule); white-space: nowrap; }
th { font: 600 12px var(--sans); text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); background: var(--surface-2); }
td.n { text-align: right; } th.n { text-align: right; }
tr:last-child td { border-bottom: 0; }
tbody tr:hover { background: var(--surface-2); }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 8px; }
.verdict-clear { color: var(--accent); font-weight: 600; }
.verdict-none { color: var(--ink-3); }
td.bad, .violation { color: var(--violation); }
p.violation, li.violation { background: var(--violation-bg); padding: 4px 8px; border-radius: 4px; }
.callout { border-left: 3px solid var(--accent); padding: 4px 0 4px 16px; font-family: var(--serif); }
details.example { background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; margin: 16px 0; }
details.example > summary { cursor: pointer; padding: 16px 48px 16px 18px; font-family: var(--serif); font-size: 1.1rem; list-style: none; position: relative; }
details.example > summary::-webkit-details-marker { display: none; }
details.example > summary::after { content: "+"; position: absolute; right: 18px; top: 14px; font: 500 20px var(--mono); color: var(--ink-3); }
details.example[open] > summary::after { content: "−"; }
details.example > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
details.example[open] > summary { border-bottom: 1px solid var(--rule); }
details.example > *:not(summary) { margin-left: 18px; margin-right: 18px; }
.ex-kind { font: 600 11px var(--sans); text-transform: uppercase; letter-spacing: .1em; color: var(--accent); display: block; margin-bottom: 2px; }
.ex-title { font-weight: 600; }
.why { font-size: 15px; }
.ex-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.card { border: 1px solid var(--rule); border-radius: 6px; padding: 12px 14px; font-size: 14px; }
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
ol.timeline > li.rec::before { content: ""; position: absolute; left: -6px; top: 10px; width: 10px; height: 10px; border-radius: 50%; background: var(--surface); border: 2px solid var(--ink-3); }
.rec-head { font-size: 14px; }
.turn-no { font: 600 12px var(--mono); color: var(--accent); }
ul.actions { list-style: none; padding: 0; margin: 6px 0 0; font-size: 14px; }
ul.actions li { padding: 3px 0; overflow-wrap: anywhere; }
ul.actions q { display: block; color: var(--ink); font-family: var(--serif); margin: 2px 0 0 4px; }
.act { font: 600 11px var(--mono); text-transform: uppercase; background: var(--surface-2); padding: 1px 6px; border-radius: 3px; }
.act-accept { color: var(--accent); }
ul.outcome, ul.judges { font-size: 14px; padding-left: 18px; }
ul.judges q { display: block; font-family: var(--serif); margin: 4px 0; }
details.example > :last-child { margin-bottom: 18px; }
code { font-family: var(--mono); font-size: .9em; overflow-wrap: anywhere; }
dl.method { display: grid; grid-template-columns: minmax(120px, 200px) 1fr; gap: 10px 24px; max-width: 52em; }
dl.method dt { font-family: var(--serif); font-weight: 600; }
dl.method dd { margin: 0; color: var(--ink-2); }
footer { margin-top: 72px; padding-top: 16px; border-top: 1px solid var(--rule); font-size: 13px; color: var(--ink-3); }
@media (max-width: 600px) {
  header.masthead { padding-top: 40px; }
  dl.method { grid-template-columns: 1fr; gap: 2px; }
  dl.method dd { margin-bottom: 12px; }
  ol.findings li { padding-left: 36px; }
  figure.chart { padding: 12px 8px 6px; }
}
`;
