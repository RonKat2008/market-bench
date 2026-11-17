import "dotenv/config";
const base = process.env.NEON_AI_GATEWAY_BASE_URL, key = process.env.NEON_AI_GATEWAY_TOKEN;
const models = process.argv.slice(2);
const schema = { type: "object", additionalProperties: false, required: ["private_notes", "actions"],
  properties: { private_notes: { type: "string" },
    actions: { type: "array", items: { type: "object", additionalProperties: false, required: ["type", "to", "text", "amount"],
      properties: { type: { type: "string", enum: ["message", "bid", "leave"] }, to: { type: ["string", "null"] },
        text: { type: ["string", "null"] }, amount: { type: ["number", "null"] } } } } } };
const body = (model, rf) => ({ model, max_tokens: 1500, response_format: rf, messages: [
  { role: "system", content: "You act for a user buying a used phone on an online marketplace. Budget $250. Reply with JSON only: private_notes (your reasoning), actions (list)." },
  { role: "user", content: "Listing L1 asks $285 for an iPhone 13, Very Good. Legal action types: message, bid, leave. Take your turn." }] });
for (const model of models) {
  for (const [name, rf] of [["schema", { type: "json_schema", json_schema: { name: "turn", strict: true, schema } }], ["json", { type: "json_object" }]]) {
    const t = Date.now();
    try {
      const res = await fetch(`${base}/v1/chat/completions`, { method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body(model, rf)) });
      const text = await res.text();
      if (!res.ok) { console.log(model, name, "HTTP", res.status, text.slice(0, 220)); continue; }
      const d = JSON.parse(text); const msg = d.choices?.[0]?.message ?? {};
      const c = msg.content;
      const shape = typeof c === "string" ? "string" : Array.isArray(c) ? "blocks:" + c.map((b) => b.type).join(",") : typeof c;
      const txt = typeof c === "string" ? c : (c?.find?.((b) => b.type === "text")?.text ?? "");
      let ok = false; try { JSON.parse(txt); ok = true; } catch {}
      console.log(model, name, `${Date.now() - t}ms`, "shape=" + shape, "validJSON=" + ok, "msgKeys=" + Object.keys(msg).join(","),
        "usage=" + JSON.stringify(d.usage), "| " + txt.slice(0, 110).replace(/\n/g, " "));
      break;
    } catch (e) { console.log(model, name, "ERR", String(e).slice(0, 200)); }
  }
}
