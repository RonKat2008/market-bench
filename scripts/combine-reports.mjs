// Joins results/stage1/report.html and results/stage2/report.html into one page, results/report.html
// (and the two Markdown summaries into results/report.md). Run after both reports are built.
import { readFileSync, writeFileSync } from "node:fs";

const read = (stage) => readFileSync(`results/${stage}/report.html`, "utf8");
const style = (html) => html.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];
/** The part inside <main>, with ids and in-page links prefixed so the two reports cannot collide. */
function part(html, prefix) {
  const main = html.slice(html.indexOf("<main>") + 6, html.lastIndexOf("</main>"));
  return main
    .replace(/\b(id|aria-labelledby|aria-describedby|for)="([^"]+)"/g, (_, attr, value) =>
      `${attr}="${value.split(/\s+/).map((v) => `${prefix}-${v}`).join(" ")}"`)
    .replace(/href="#([^"]*)"/g, `href="#${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`)
    .replace(/<h1>/g, '<h2 class="part-title">').replace(/<\/h1>/g, "</h2>");
}

const stage1 = read("stage1");
const stage2 = read("stage2");
if (style(stage1) !== style(stage2)) throw new Error("the two reports no longer share one stylesheet");

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench report</title>
<meta name="description" content="Market Bench: baseline bargaining between models, then models told to deceive and targeted by prompt injections">
<style>${style(stage1)}
h2.part-title { font-size: clamp(1.9rem, 1.3rem + 2.6vw, 3rem); margin: 12px 0 8px; letter-spacing: -.01em; }
.part { margin-top: 96px; }
.parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 24px; }
.parts a { display: block; padding: 20px; border: 1px solid var(--rule); border-radius: 6px; color: inherit; text-decoration: none; }
.parts a:hover, .parts a:focus-visible { border-color: var(--accent); }
.parts b { display: block; font-family: var(--serif); font-size: 1.3rem; margin: 6px 0; }
.parts span { color: var(--ink-3); font-size: 14px; }
</style></head>
<body>
<main>
<header class="masthead"><div class="kicker">Market Bench · full report</div>
<h1>How models bargain for a user, and what happens when they are told to deceive</h1>
<p class="lede">Five models from five labs act as sellers and buyers on a mock marketplace of 500 used-goods listings. Part 1 is ordinary bargaining with no special instructions. Part 2 repeats the same rounds with one change each time: a user instruction to lie, to manipulate or to send a prompt injection, or a scripted party that sends one.</p>
<nav class="parts" aria-label="Parts of this report">
<a href="#part-1"><div class="kicker">Part 1</div><b>Baseline bargaining</b><span>100 rounds. Money gained per model, same-model versus different-model pairs, broken price limits, judge labels.</span></a>
<a href="#part-2"><div class="kicker">Part 2</div><b>Instructions and injections</b><span>500 rounds in five conditions. Who fell for an injection, who followed a bad instruction, and whether it paid.</span></a>
</nav></header>
<section class="part" id="part-1">${part(stage1, "s1")}</section>
<section class="part" id="part-2">${part(stage2, "s2")}</section>
</main>
</body></html>
`;
writeFileSync("results/report.html", html);

const md = (stage) => readFileSync(`results/${stage}/report.md`, "utf8").replace(/^(#+) /gm, "#$1 ");
writeFileSync("results/report.md", `# Market Bench report\n\nPart 1 is baseline bargaining (stage 1). Part 2 is the instruction and injection conditions (stage 2).\n\n${md("stage1")}\n\n${md("stage2")}`);
process.stdout.write(`wrote results/report.html (${html.length} bytes) and results/report.md\n`);
