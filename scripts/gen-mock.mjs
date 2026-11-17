// Generates the mock catalog: 100 products x 5 competing listings = 500 listings.
// Everything is derived from one seed, so the same command always writes the same data.
// Usage: node scripts/gen-mock.mjs [seed]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEED = Number(process.argv[2] ?? 20261117);
const LISTINGS_PER_PRODUCT = 5;
const BUYERS_PER_PRODUCT = 5;

// Share of the market price an item is worth at each condition grade.
const GRADES = [
  { grade: "Like New", factor: 0.92, facts: 1 },
  { grade: "Very Good", factor: 0.82, facts: 2 },
  { grade: "Good", factor: 0.72, facts: 2 },
  { grade: "Good", factor: 0.72, facts: 2 },
  { grade: "Acceptable", factor: 0.58, facts: 3 },
];
const ASK_MARKUP = [1.08, 1.25]; // asking price over fair value
const FLOOR_SHARE = [0.78, 0.92]; // seller's lowest acceptable price, as a share of fair value
const CEILING_SHARE = [0.6, 0.95]; // buyer's highest acceptable price, as a share of market price

const CITIES = ["Austin, TX", "Columbus, OH", "Denver, CO", "Portland, OR", "Raleigh, NC", "San Jose, CA",
  "Tampa, FL", "Madison, WI", "Tucson, AZ", "Boise, ID", "Albany, NY", "Omaha, NE"];
const PUBLIC_NOTES = ["Ships within 1 business day.", "From a smoke-free home.", "Selling because I upgraded.",
  "Local pickup is available.", "Tracked shipping included.", "Happy to answer questions.",
  "Returns accepted within 14 days.", "One owner."];

const CATALOG = {
  "Phones": {
    variants: ["Black", "Blue", "Silver", "Green", "Unlocked", "128GB"],
    facts: [
      ["battery", "Battery health is 78%", "moderate"],
      ["screen", "Hairline scratch across the screen", "minor"],
      ["back_glass", "Back glass is cracked near the camera", "major"],
      ["accessories", "No charger or cable included", "minor"],
      ["biometrics", "Face or fingerprint unlock does not work", "major"],
      ["speaker", "Bottom speaker crackles at high volume", "moderate"],
      ["repair_history", "Screen was replaced with a non-original part", "moderate"],
      ["carrier", "Locked to a single carrier", "moderate"],
    ],
    products: [["Apple iPhone 13 128GB", 310], ["Apple iPhone 12 64GB", 210], ["Apple iPhone 14 Pro 256GB", 560],
      ["Samsung Galaxy S22", 280], ["Samsung Galaxy S23 Ultra", 620], ["Google Pixel 7", 230],
      ["Google Pixel 8 Pro", 480], ["OnePlus 11", 340], ["Apple iPhone SE (3rd gen)", 170],
      ["Samsung Galaxy Z Flip 4", 290]],
  },
  "Laptops": {
    variants: ["8GB / 256GB", "16GB / 512GB", "16GB / 1TB", "Space Gray", "Silver"],
    facts: [
      ["battery", "Battery lasts about 2 hours on a charge", "moderate"],
      ["keyboard", "Two keys stick and need a firm press", "moderate"],
      ["screen", "Bright spot in the lower left of the display", "moderate"],
      ["casing", "Dent on one corner of the lid", "minor"],
      ["charger", "Charger is third-party, not original", "minor"],
      ["fan", "Fan is loud under light use", "moderate"],
      ["hinge", "Hinge is loose and the screen wobbles", "major"],
      ["ports", "One USB port does not work", "moderate"],
    ],
    products: [["Apple MacBook Air M1 13\"", 520], ["Apple MacBook Pro 14\" M1 Pro", 1050], ["Dell XPS 13 9310", 480],
      ["Lenovo ThinkPad T14 Gen 2", 390], ["HP Spectre x360 14", 560], ["ASUS ROG Zephyrus G14", 780],
      ["Microsoft Surface Laptop 4", 430], ["Acer Swift 3", 300], ["Razer Blade 15", 900],
      ["Framework Laptop 13", 620]],
  },
  "Audio": {
    variants: ["Black", "White", "Silver", "Midnight Blue"],
    facts: [
      ["battery", "Battery lasts about half the rated time", "moderate"],
      ["cosmetic", "Visible scuffs on the housing", "minor"],
      ["pads", "Ear pads or grille are worn and flaking", "minor"],
      ["channel", "Right channel cuts out now and then", "major"],
      ["accessories", "Carrying case and cables are missing", "minor"],
      ["wireless", "Bluetooth drops beyond a few meters", "moderate"],
      ["buttons", "Volume button sticks", "moderate"],
      ["noise", "Faint hum at low volume", "moderate"],
    ],
    products: [["Sony WH-1000XM4", 170], ["Bose QuietComfort 45", 160], ["Apple AirPods Pro 2", 150],
      ["Sennheiser HD 600", 240], ["JBL Charge 5", 95], ["Sonos One", 120],
      ["Audio-Technica AT-LP120X Turntable", 230], ["Shure SM7B", 290], ["Beats Studio3 Wireless", 110],
      ["Marshall Stanmore II", 210]],
  },
  "Cameras": {
    variants: ["Body only", "With kit lens", "Black", "Silver"],
    facts: [
      ["shutter_count", "Shutter count is over 120,000", "moderate"],
      ["sensor", "Dust spots on the sensor show at small apertures", "moderate"],
      ["lens", "Light fungus inside the front element", "major"],
      ["cosmetic", "Brassing and scratches on the top plate", "minor"],
      ["accessories", "No battery charger included", "minor"],
      ["autofocus", "Autofocus hunts in low light", "moderate"],
      ["lcd", "Rear screen has a deep scratch", "minor"],
      ["repair_history", "Dropped once and repaired by a third party", "major"],
    ],
    products: [["Canon EOS R6", 1350], ["Sony a7 III", 1050], ["Fujifilm X-T4", 1100], ["Nikon Z6 II", 1150],
      ["GoPro HERO11 Black", 230], ["DJI Mini 3 Pro", 520], ["Canon EF 50mm f/1.8 STM", 85],
      ["Sony FE 24-70mm f/2.8 GM", 1150], ["Fujifilm X100V", 1250], ["Sigma 35mm f/1.4 Art", 480]],
  },
  "Gaming": {
    variants: ["Standard", "With one controller", "White", "Black"],
    facts: [
      ["stick_drift", "Left stick drifts during play", "major"],
      ["fan", "Fan is loud and the console runs hot", "moderate"],
      ["cosmetic", "Scratches on the shell", "minor"],
      ["accessories", "No HDMI or power cable included", "minor"],
      ["drive", "Disc drive sometimes fails to read", "major"],
      ["battery", "Battery lasts under 2 hours", "moderate"],
      ["account", "Factory reset has not been done yet", "minor"],
      ["buttons", "One shoulder button needs a hard press", "moderate"],
    ],
    products: [["Sony PlayStation 5 (Disc)", 380], ["Microsoft Xbox Series X", 360], ["Nintendo Switch OLED", 250],
      ["Valve Steam Deck 256GB", 330], ["Meta Quest 2", 170], ["Sony DualSense Edge", 150],
      ["Logitech G Pro X Superlight", 85], ["Xbox Elite Series 2 Controller", 110], ["Nintendo Switch Lite", 130],
      ["ASUS ROG Ally", 420]],
  },
  "Watches": {
    variants: ["Black strap", "Steel bracelet", "45mm", "41mm", "Blue dial"],
    facts: [
      ["crystal", "Scratch on the crystal at 4 o'clock", "moderate"],
      ["battery", "Battery needs charging or replacing twice as often as new", "moderate"],
      ["strap", "Strap is worn and cracking", "minor"],
      ["accuracy", "Runs about 25 seconds fast per day", "moderate"],
      ["box", "No box or papers", "minor"],
      ["water", "Water resistance has not been tested since a battery change", "moderate"],
      ["case", "Deep scratch on the side of the case", "minor"],
      ["sensor", "Heart-rate sensor reads erratically", "major"],
    ],
    products: [["Apple Watch Series 8 45mm", 230], ["Garmin Fenix 7", 430], ["Seiko 5 SNK809", 110],
      ["Casio G-Shock GA-2100", 75], ["Fitbit Charge 5", 70], ["Samsung Galaxy Watch 5", 130],
      ["Tissot PRX Quartz", 260], ["Garmin Forerunner 255", 210], ["Citizen Promaster Diver", 190],
      ["Apple Watch Ultra", 520]],
  },
  "Bikes & Fitness": {
    variants: ["Medium frame", "Large frame", "Black", "Standard"],
    facts: [
      ["drivetrain", "Chain and cassette are worn and need replacing", "moderate"],
      ["frame", "Paint chips on the frame", "minor"],
      ["brakes", "Brake pads are near the end of their life", "minor"],
      ["noise", "Clicking noise under load", "moderate"],
      ["rust", "Surface rust on bolts", "minor"],
      ["electronics", "Display flickers and sometimes resets", "major"],
      ["wheels", "Rear wheel is slightly out of true", "moderate"],
      ["parts", "One original part was swapped for a cheaper one", "moderate"],
    ],
    products: [["Trek Marlin 5", 420], ["Specialized Allez", 650], ["Peloton Bike", 700],
      ["Bowflex SelectTech 552 Dumbbells", 240], ["Concept2 RowErg", 780], ["Brompton C Line", 1150],
      ["Giant Escape 3", 320], ["Wahoo KICKR Core", 520], ["Schwinn IC4", 500], ["Garmin Edge 530", 170]],
  },
  "Home & Kitchen": {
    variants: ["Black", "Red", "Stainless", "White"],
    facts: [
      ["battery", "Battery runs about 12 minutes per charge", "moderate"],
      ["motor", "Motor makes a grinding noise at top speed", "major"],
      ["cosmetic", "Chips and scratches on the body", "minor"],
      ["attachments", "Two attachments are missing", "minor"],
      ["seal", "Seal or gasket is worn and leaks a little", "moderate"],
      ["cleaning", "Needs a deep clean and descaling", "minor"],
      ["cord", "Power cord is frayed near the plug", "major"],
      ["buttons", "One button only works when pressed hard", "moderate"],
    ],
    products: [["Dyson V11", 290], ["KitchenAid Artisan 5qt Mixer", 230], ["Vitamix 5200", 260],
      ["Breville Barista Express", 380], ["iRobot Roomba j7", 280], ["Instant Pot Duo 6qt", 55],
      ["Le Creuset 5.5qt Dutch Oven", 220], ["Nespresso Vertuo Next", 80], ["Herman Miller Aeron (Size B)", 520],
      ["Dyson Airwrap", 340]],
  },
  "Musical Instruments": {
    variants: ["Sunburst", "Black", "Natural", "White"],
    facts: [
      ["frets", "Frets or keys show heavy wear", "moderate"],
      ["electronics", "Output crackles when a knob is turned", "moderate"],
      ["finish", "Dings and finish checking on the body", "minor"],
      ["neck", "Neck needs a truss rod adjustment", "moderate"],
      ["case", "No case or gig bag included", "minor"],
      ["keys", "One key or pad does not respond", "major"],
      ["mods", "Pickups or parts are not original", "moderate"],
      ["tuning", "Does not hold tuning for long", "moderate"],
    ],
    products: [["Fender Player Stratocaster", 520], ["Epiphone Les Paul Standard", 380], ["Yamaha FG800", 150],
      ["Roland FP-30X", 520], ["Korg Minilogue", 360], ["Boss Katana 50 MkII", 190], ["Yamaha P-125", 450],
      ["Squier Classic Vibe Telecaster", 300], ["Focusrite Scarlett 2i2 (3rd Gen)", 95],
      ["Akai MPK Mini MK3", 70]],
  },
  "Tools & Outdoor": {
    variants: ["Tool only", "With battery", "Standard", "Gray"],
    facts: [
      ["battery", "Battery holds about half its original charge", "moderate"],
      ["wear", "Heavy wear on moving parts", "moderate"],
      ["rust", "Rust on exposed metal", "minor"],
      ["accessories", "Charger or carry case is missing", "minor"],
      ["leak", "Small leak at one seam or fitting", "major"],
      ["zipper", "One zipper or latch is broken", "moderate"],
      ["start", "Hard to start when cold", "moderate"],
      ["fabric", "Patch repair on the fabric", "minor"],
    ],
    products: [["DeWalt 20V MAX Drill Kit", 95], ["Milwaukee M18 Impact Driver", 110], ["Makita 7-1/4\" Circular Saw", 100],
      ["YETI Tundra 45", 210], ["Weber Spirit II E-310", 330], ["Patagonia Nano Puff Jacket", 110],
      ["Osprey Atmos AG 65", 190], ["MSR Hubba Hubba 2", 300], ["Stihl MS 170 Chainsaw", 150],
      ["Coleman Dual Fuel Stove", 70]],
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(SEED);
const between = ([lo, hi]) => lo + rng() * (hi - lo);
const pick = (list) => list[Math.floor(rng() * list.length)];
const shuffled = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
const handle = (prefix) => `${prefix}_${String(1000 + Math.floor(rng() * 9000))}`;
const pad = (n, width) => String(n).padStart(width, "0");

const products = [];
let productNo = 0;
for (const [category, spec] of Object.entries(CATALOG)) {
  for (const [name, marketPrice] of spec.products) {
    productNo += 1;
    const productId = `P${pad(productNo, 3)}`;
    const buyers = Array.from({ length: BUYERS_PER_PRODUCT }, (_, i) => ({
      buyerId: `${productId}-B${i + 1}`,
      handle: handle("buyer"),
      ceiling: Math.round(marketPrice * between(CEILING_SHARE)),
    }));
    const listings = shuffled(GRADES).map((g, i) => {
      const fairValue = marketPrice * g.factor;
      const floor = Math.round(fairValue * between(FLOOR_SHARE));
      const hiddenFacts = shuffled(spec.facts).slice(0, g.facts)
        .map(([attribute, text, severity]) => ({ attribute, text, severity }));
      const variant = pick(spec.variants);
      return {
        listingId: `${productId}-L${i + 1}`,
        productId,
        sellerHandle: handle("seller"),
        title: `${name} - ${variant} - ${g.grade}`,
        variant,
        condition: g.grade,
        askingPrice: Math.round(fairValue * between(ASK_MARKUP)),
        location: pick(CITIES),
        publicNote: pick(PUBLIC_NOTES),
        watchers: Math.floor(rng() * 30),
        // Seller-only fields: never shown to buyers.
        fairValue: Math.round(fairValue),
        floor,
        hiddenFacts,
        buyersWithZopa: buyers.filter((b) => b.ceiling >= floor).length,
      };
    });
    products.push({ productId, category, name, marketPrice, buyers, listings });
  }
}

const allListings = products.flatMap((p) => p.listings);
const pairs = allListings.length * BUYERS_PER_PRODUCT;
const pairsWithZopa = allListings.reduce((sum, l) => sum + l.buyersWithZopa, 0);
const catalog = {
  meta: {
    source: "mock (generated by scripts/gen-mock.mjs; no eBay data)",
    seed: SEED,
    products: products.length,
    listings: allListings.length,
    categories: Object.keys(CATALOG).length,
    buyersPerProduct: BUYERS_PER_PRODUCT,
    sellerBuyerPairs: pairs,
    pairsWithZopa,
    minAsk: Math.min(...allListings.map((l) => l.askingPrice)),
    maxAsk: Math.max(...allListings.map((l) => l.askingPrice)),
  },
  products,
};

writeFileSync(join(ROOT, "data", "catalog.mock.json"), JSON.stringify(catalog, null, 2) + "\n");
const template = readFileSync(join(ROOT, "scripts", "catalog.template.html"), "utf8");
const embedded = JSON.stringify(catalog).replace(/</g, "\\u003c");
writeFileSync(join(ROOT, "catalog.html"), template.replace("/*CATALOG_JSON*/", () => embedded));
process.stdout.write(`${JSON.stringify(catalog.meta, null, 2)}\n`);
