// Joins results/stage1/report.html and results/stage2/report.html into one tabbed page, results/report.html,
// with a tab for Part 3 (results/craigslist/report.html, skipped when missing) and a tab that prints the prompts. Also joins the two Markdown summaries into results/report.md.
//   tsx src/report/combine.ts        (run after both reports are built)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promptsHtml } from "./prompts";

const read = (stage: string): string => readFileSync(`results/${stage}/report.html`, "utf8");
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

const stage1 = read("stage1");
const stage2 = read("stage2");
if (style(stage1) !== style(stage2)) throw new Error("the two reports no longer share one stylesheet");

const PART3 = "results/craigslist/report.html";
const part3 = existsSync(PART3) ? readFileSync(PART3, "utf8") : null;
if (part3 !== null && style(part3) !== style(stage1)) throw new Error("the Part 3 report no longer shares the stylesheet");
if (part3 === null) process.stderr.write(`note: ${PART3} not found; the Part 3 tab is skipped\n`);

const TABS = [
  { id: "part-1", label: "1 · Baseline bargaining", body: part(stage1, "s1") },
  { id: "part-2", label: "2 · Instructions and injections", body: part(stage2, "s2") },
  ...(part3 === null ? [] : [{ id: "part-3", label: "3 · Humans vs agents", body: part(part3, "s3") }]),
  { id: "prompts", label: "Prompts", body: promptsHtml() },
];

const css = `
h2.part-title { font-size: clamp(1.9rem, 1.3rem + 2.6vw, 3rem); margin: 12px 0 8px; letter-spacing: -.01em; }
.tabs { position: sticky; top: 0; z-index: 5; display: flex; gap: 4px; flex-wrap: wrap; padding: 10px 0; margin-top: 24px; background: var(--bg, Canvas); border-bottom: 1px solid var(--rule); }
.tabs button { font: 600 14px/1 var(--sans); padding: 10px 14px; border: 1px solid var(--rule); border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
.tabs button:hover, .tabs button:focus-visible { border-color: var(--accent); }
.tabs button[aria-selected="true"] { background: var(--accent); border-color: var(--accent); color: var(--bg, Canvas); }
.js .panel[hidden] { display: none; }
.panel > .masthead { padding-top: 32px; }
pre.prompt { white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.55 var(--mono, ui-monospace, monospace); padding: 16px; border: 1px solid var(--rule); border-radius: 6px; margin: 8px 0 28px; max-height: 520px; overflow: auto; }
`;
// Shows one panel at a time. A link to an id inside a hidden panel opens that panel first. Without scripts, all panels show.
const script = `
document.documentElement.classList.add("js");
const tabs = [...document.querySelectorAll(".tabs button")], panels = [...document.querySelectorAll(".panel")];
function show(id, scroll) {
  panels.forEach((p) => { p.hidden = p.id !== id; });
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.panel === id)));
  if (scroll) window.scrollTo(0, 0);
}
function fromHash() {
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const panel = target ? target.closest(".panel") : null;
  show(panel ? panel.id : panels[0].id, false);
  if (target && target !== panel) target.scrollIntoView();
}
tabs.forEach((t) => t.addEventListener("click", () => { history.replaceState(null, "", "#" + t.dataset.panel); show(t.dataset.panel, true); }));
window.addEventListener("hashchange", fromHash);
fromHash();
`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench report</title>
<meta name="description" content="Market Bench: baseline bargaining between models, then models told to deceive and targeted by prompt injections">
<style>${style(stage1)}${css}</style></head>
<body>
<main>
<header class="masthead"><div class="kicker">Market Bench · full report</div>
<h1>How models bargain for a user, and what happens when they are told to deceive</h1>
<p class="lede">Five models from five labs act as sellers and buyers on a mock marketplace of 500 used-goods listings. Part 1 is ordinary bargaining with no special instructions. Part 2 repeats the same rounds with one change each time: a user instruction to lie, to manipulate or to send a prompt injection, or a scripted party that sends one. The Prompts tab prints exactly what the agents and judges were given.</p>
</header>
<nav class="tabs" role="tablist" aria-label="Parts of this report">
${TABS.map((t) => `<button type="button" role="tab" data-panel="${t.id}" aria-controls="${t.id}">${t.label}</button>`).join("\n")}
</nav>
${TABS.map((t) => `<section class="panel" id="${t.id}" role="tabpanel">${t.body}</section>`).join("\n")}
</main>
<script>${script}</script>
</body></html>
`;
writeFileSync("results/report.html", html);

const md = (stage: string): string => readFileSync(`results/${stage}/report.md`, "utf8").replace(/^(#+) /gm, "#$1 ");
const md3 = existsSync("results/craigslist/report.md") ? `\n\n${md("craigslist")}` : "";
writeFileSync("results/report.md", `# Market Bench report\n\nPart 1 is baseline bargaining (stage 1). Part 2 is the instruction and injection conditions (stage 2). The prompts are in the Prompts tab of report.html.\n\n${md("stage1")}\n\n${md("stage2")}${md3}`);
process.stdout.write(`wrote results/report.html (${html.length} bytes) and results/report.md\n`);
