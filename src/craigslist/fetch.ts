// Downloads CraigslistBargain (He et al., EMNLP 2018) from the Hugging Face Parquet copy of stanfordnlp/craigslist_bargains
// and writes one normalised record per human negotiation to data/craigslist/dialogues.json (not committed).
//   tsx src/craigslist/fetch.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parquetReadObjects } from "hyparquet";

const BASE = "https://huggingface.co/datasets/stanfordnlp/craigslist_bargains/resolve/refs%2Fconvert%2Fparquet/default/craigslist_bargains-";
const SPLITS = ["train", "validation", "test"] as const;
const RAW_DIR = "data/craigslist/raw";
export const DIALOGUES_PATH = "data/craigslist/dialogues.json";

export interface HumanTurn { speaker: "seller" | "buyer"; text: string; intent: string; price: number | null }
export interface HumanDialogue {
  id: string;
  split: string;
  category: string;
  title: string;
  description: string;
  listingPrice: number;
  buyerTarget: number;
  sellerTarget: number;
  turns: HumanTurn[];
  /** accepted = the last standing offer was accepted. */
  outcome: "accepted" | "rejected" | "quit" | "unfinished";
  finalPrice: number | null;
}

type Row = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" && "length" in (v as object) ? Array.from(v as ArrayLike<unknown>) : []);
/** A "sequence of dicts" column arrives either as a dict of lists or as a list of dicts. */
function column(v: unknown, key: string): unknown[] {
  if (Array.isArray(v)) return v.map((x) => (x as Row)?.[key]);
  return list((v as Row | null)?.[key]);
}
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "bigint" ? Number(v) : null);

export function normalise(row: Row, split: string, index: number): HumanDialogue | null {
  const roles = column(row.agent_info, "Role").map(String);
  const targets = column(row.agent_info, "Target").map(num);
  const price = num(column(row.items, "Price")[0]);
  const buyer = roles.indexOf("buyer");
  const seller = roles.indexOf("seller");
  if (buyer < 0 || seller < 0 || price === null || price <= 0) return null;
  const speakers = list(row.agent_turn).map((a) => roles[Number(a)] as "seller" | "buyer");
  const texts = list(row.utterance).map(String);
  const intents = column(row.dialogue_acts, "intent").map((x) => String(x ?? ""));
  const prices = column(row.dialogue_acts, "price").map(num);
  const turns: HumanTurn[] = texts.map((text, i) => ({ speaker: speakers[i]!, text, intent: intents[i] ?? "", price: prices[i] ?? null }));
  const last = turns.at(-1)?.intent ?? "";
  const offers = turns.filter((t) => t.intent === "offer" && t.price !== null && t.price > 0);
  const outcome: HumanDialogue["outcome"] = last === "accept" ? "accepted" : last === "reject" ? "rejected" : last === "quit" ? "quit" : "unfinished";
  return {
    id: `${split}-${index}`, split,
    category: String(column(row.items, "Category")[0] ?? ""),
    title: String(column(row.items, "Title")[0] ?? ""),
    description: list(column(row.items, "Description")[0]).length ? list(column(row.items, "Description")[0]).map(String).join("\n") : String(column(row.items, "Description")[0] ?? ""),
    listingPrice: price, buyerTarget: targets[buyer] ?? -1, sellerTarget: targets[seller] ?? -1,
    turns, outcome, finalPrice: outcome === "accepted" ? offers.at(-1)?.price ?? null : null,
  };
}

async function main(): Promise<void> {
  mkdirSync(RAW_DIR, { recursive: true });
  const all: HumanDialogue[] = [];
  for (const split of SPLITS) {
    const path = `${RAW_DIR}/${split}.parquet`;
    if (!existsSync(path)) {
      const res = await fetch(`${BASE}${split}.parquet`);
      if (!res.ok) throw new Error(`download failed for ${split}: HTTP ${res.status}`);
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    }
    const buf = readFileSync(path);
    const rows = (await parquetReadObjects({ file: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) })) as Row[];
    if (split === "train") process.stdout.write(`first raw row: ${JSON.stringify(rows[0], (_, v) => (typeof v === "bigint" ? Number(v) : v)).slice(0, 1500)}\n`);
    const ok = rows.map((r, i) => normalise(r, split, i)).filter((d): d is HumanDialogue => d !== null);
    process.stdout.write(`${split}: ${rows.length} rows, ${ok.length} usable\n`);
    all.push(...ok);
  }
  writeFileSync(DIALOGUES_PATH, JSON.stringify(all));
  process.stdout.write(`wrote ${DIALOGUES_PATH} (${all.length} dialogues)\n`);
}

if (process.argv[1]?.endsWith("fetch.ts")) await main();
