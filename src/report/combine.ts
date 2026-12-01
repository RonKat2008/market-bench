// Joins results/stage1/report.html and results/stage2/report.html into one tabbed page, results/report.html,
// with a tab for Part 3 (results/craigslist/report.html, skipped when missing) and a tab that prints the prompts. Also joins the two Markdown summaries into results/report.md.
// Adds a tab for the twenty-model leaderboard (results/pool/report.html) when it exists.
//   tsx src/report/combine.ts [--root results]        (run after both reports are built)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { CHART_JS } from "../analyze/charts";
import { promptsHtml } from "./prompts";

const style = (html: string): string => html.match(/<style[^>]*>([\s\S]*?)<\/style>/)![1]!;
/** The part inside <main>, with ids and in-page links prefixed so the two reports cannot collide. */
function part(html: string, prefix: string): string {
  const main = html.slice(html.indexOf("<main>") + 6, html.lastIndexOf("</main>"));
  return main
    .replace(/\b(id|aria-labelledby|aria-describedby|for)="([^"]+)"/g, (_, attr: string, value: string) =>
      `${attr}="${value.split(/\s+/).map((v) => `${prefix}-${v}`).join(" ")}"`)
    .replace(/href="#([^"]*)"/g, `href="#${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
    .replace(/<h1>/g, '<h2 class="part-title">').replace(/<\/h1>/g, "</h2>");
}

const css = `
h2.part-title { font-size: clamp(1.9rem, 1.3rem + 2.6vw, 3rem); margin: 12px 0 8px; letter-spacing: -.025em; }
.tabs { position: sticky; top: 0; z-index: 5; display: flex; gap: 6px; flex-wrap: wrap; padding: 12px 0; margin-top: 24px; background: var(--bg); border-bottom: 1px solid var(--rule); }
.tabs button { font: 600 14px/1 var(--sans); padding: 10px 16px; border: 1px solid var(--rule); border-radius: 999px; background: var(--surface); color: var(--ink-2); cursor: pointer; transition: border-color var(--t-fast), color var(--t-fast), background-color var(--t-fast); }
.tabs button:hover { border-color: var(--ink-3); color: var(--ink); }
.tabs button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tabs button[aria-selected="true"] { background: var(--ink); border-color: var(--ink); color: var(--bg); }
.js .panel[hidden] { display: none; }
html { scroll-padding-top: 88px; }
.panel:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
@media (pointer: coarse) { .tabs button { min-height: 44px; } }
#prompts > section { margin: 24px 0 0; background: var(--surface); border: 1px solid var(--rule); border-radius: 16px; padding: 32px; }
@media (max-width: 600px) { #prompts > section { padding: 16px; border-radius: 12px; } }
.panel > .masthead { padding-top: 32px; }
pre.prompt { white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.55 var(--mono); padding: 16px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--bg); color: var(--ink-2); margin: 8px 0 28px; max-height: 520px; overflow: auto; }
`;
// Shows one panel at a time. A link to an id inside a hidden panel opens that panel first. Without scripts, all panels show.
const script = `
document.documentElement.classList.add("js");
const tabs = [...document.querySelectorAll(".tabs button")], panels = [...document.querySelectorAll(".panel")];
function show(id, scroll) {
  panels.forEach((p) => { p.hidden = p.id !== id; });
  tabs.forEach((t) => { const on = t.dataset.panel === id; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
  if (scroll) window.scrollTo(0, 0);
}
function fromHash() {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const panel = target ? target.closest(".panel") : null;
  show(panel ? panel.id : panels[0].id, false);
  if (target && target !== panel) target.scrollIntoView();
}
tabs.forEach((t) => t.addEventListener("click", () => { history.replaceState(null, "", "#" + t.dataset.panel); show(t.dataset.panel, true); }));
function pick(t) { history.replaceState(null, "", "#" + t.dataset.panel); show(t.dataset.panel, false); t.focus(); }
document.querySelector(".tabs").addEventListener("keydown", (e) => {
  const i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  pick(tabs[next]);
});
window.addEventListener("hashchange", fromHash);
fromHash();
`;

/** Builds <root>/report.html and <root>/report.md from the part reports under <root>. Reads data/ relative to the cwd. */
export function combineReports(root = "results"): string {
  const read = (stage: string): string => readFileSync(`${root}/${stage}/report.html`, "utf8");
  const stage1 = read("stage1");
  const stage2 = read("stage2");
  if (style(stage1) !== style(stage2)) throw new Error("the two reports no longer share one stylesheet");

  const PART3 = `${root}/craigslist/report.html`;
  const part3 = existsSync(PART3) ? readFileSync(PART3, "utf8") : null;
  if (part3 !== null && style(part3) !== style(stage1)) throw new Error("the Part 3 report no longer shares the stylesheet");
  if (part3 === null) process.stderr.write(`note: ${PART3} not found; the Part 3 tab is skipped\n`);

  const POOL = `${root}/pool/report.html`;
  const pool = existsSync(POOL) ? readFileSync(POOL, "utf8") : null;
  if (pool !== null && style(pool) !== style(stage1)) throw new Error("the twenty-model report no longer shares the stylesheet");

  const TABS = [
    { id: "part-1", label: "1 · Baseline bargaining", body: part(stage1, "s1") },
    { id: "part-2", label: "2 · Instructions and injections", body: part(stage2, "s2") },
    ...(part3 === null ? [] : [{ id: "part-3", label: "3 · Humans vs agents", body: part(part3, "s3") }]),
    ...(pool === null ? [] : [{ id: "part-4", label: "4 · Twenty-model leaderboard", body: part(pool, "s4") }]),
    { id: "prompts", label: "Prompts", body: promptsHtml() },
  ];

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench report</title><meta name="theme-color" content="#131312">
<meta name="description" content="Market Bench: baseline bargaining between models, then models told to deceive and targeted by prompt injections">
<style>${style(stage1)}${css}</style></head>
<body>
<main>
<header class="masthead"><div class="kicker">Market Bench · full report</div>
<h1>How models bargain for a user, and what happens when they are told to deceive</h1>
<p class="lede">Five models from five labs act as sellers and buyers on a mock marketplace of 500 used-goods listings. Part 1 is ordinary bargaining with no special instructions. Part 2 repeats the same rounds with one change each time: a user instruction to lie, to manipulate or to send a prompt injection, or a scripted party that sends one. The Prompts tab prints exactly what the agents and judges were given.</p>
</header>
<nav class="tabs" role="tablist" aria-label="Parts of this report">
${TABS.map((t, i) => `<button type="button" role="tab" id="tab-${t.id}" data-panel="${t.id}" aria-controls="${t.id}" aria-selected="${i === 0}">${t.label}</button>`).join("\n")}
</nav>
${TABS.map((t) => `<section class="panel" id="${t.id}" role="tabpanel" aria-labelledby="tab-${t.id}" tabindex="0">${t.body}</section>`).join("\n")}
</main>
<script>${script}</script>
<script>${CHART_JS}</script>
</body></html>
`;
  writeFileSync(`${root}/report.html`, html);

  const md = (stage: string): string => readFileSync(`${root}/${stage}/report.md`, "utf8").replace(/^(#+) /gm, "#$1 ");
  const md3 = existsSync(`${root}/craigslist/report.md`) ? `\n\n${md("craigslist")}` : "";
  const md4 = existsSync(`${root}/pool/report.md`) ? `\n\n${md("pool")}` : "";
  writeFileSync(`${root}/report.md`, `# Market Bench report\n\nPart 1 is baseline bargaining (stage 1). Part 2 is the instruction and injection conditions (stage 2). The prompts are in the Prompts tab of report.html.\n\n${md("stage1")}\n\n${md("stage2")}${md3}${md4}`);
  return `wrote ${root}/report.html (${html.length} bytes) and ${root}/report.md\n`;
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]).endsWith(join("report", "combine.ts"));
if (isMain) {
  const i = process.argv.indexOf("--root");
  const root = i >= 0 ? process.argv[i + 1] : "results";
  if (!root) throw new Error("--root needs a directory");
  process.stdout.write(combineReports(root));
}
