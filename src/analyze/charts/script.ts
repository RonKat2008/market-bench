// Custom chart tooltip. Marks carry data-tip; the tip is set with textContent, never as HTML,
// and is clamped to the viewport. Included once per page, before </body>.
export const CHART_JS = `
(() => {
  const tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.setAttribute("aria-hidden", "true");
  tip.hidden = true;
  document.body.appendChild(tip);
  let current = false;
  const PAD = 8, OFF = 14;
  function place(x, y) {
    const r = tip.getBoundingClientRect();
    let left = x + OFF, top = y - r.height - OFF;
    if (left + r.width > innerWidth - PAD) left = x - r.width - OFF;
    if (top < PAD) top = y + OFF;
    left = Math.max(PAD, Math.min(left, innerWidth - r.width - PAD));
    top = Math.max(PAD, Math.min(top, innerHeight - r.height - PAD));
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function show(el, x, y) {
    current = el;
    tip.textContent = el.getAttribute("data-tip") || "";
    tip.hidden = false;
    place(x, y);
  }
  function hide() { current = false; tip.hidden = true; }
  const markOf = (t) => (t && t.closest ? t.closest("[data-tip]") : false);
  document.addEventListener("pointerover", (e) => { const el = markOf(e.target); if (el) show(el, e.clientX, e.clientY); });
  document.addEventListener("pointermove", (e) => { if (current && markOf(e.target) === current) place(e.clientX, e.clientY); });
  document.addEventListener("pointerout", (e) => { if (current && !current.contains(e.relatedTarget)) hide(); });
  document.addEventListener("focusin", (e) => {
    const el = markOf(e.target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    show(el, r.left + r.width / 2, r.top);
  });
  document.addEventListener("focusout", (e) => { if (markOf(e.target) === current) hide(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && current) hide(); });
  window.addEventListener("scroll", () => { if (current) hide(); }, { passive: true });
})();
`;
