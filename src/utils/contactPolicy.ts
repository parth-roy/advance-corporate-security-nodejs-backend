// ============================================================
// ACS Backend — Global Contact & WhatsApp Policy (Mirror)
// ============================================================
// Rule 1 (GLOBAL — NO EXCEPTIONS):
//   ALL WhatsApp routing & alerts MUST use +91 93314 88999 (919331488999).
//
// Rule 2 (STRICT CALL ROUTING):
//   - West Bengal ONLY  → +91 93399 88999 / +91 79801 47044 / +91 94770 06681
//   - Everywhere else   → +91 93314 88999 ONLY
// ============================================================

export const GLOBAL_WHATSAPP_PHONE = "+91 93314 88999";
export const GLOBAL_WHATSAPP_DIGITS = "919331488999";

export const NATIONAL_PRIMARY_PHONE = "+91 93314 88999";
export const NATIONAL_PHONES = ["+91 93314 88999"] as const;
export const NATIONAL_PHONE_DISPLAY = "+91 93314 88999";

export const WB_PRIMARY_PHONE = "+91 93399 88999";
export const WB_PHONES = [
  "+91 93399 88999",
  "+91 79801 47044",
  "+91 94770 06681",
] as const;
export const WB_PHONE_DISPLAY =
  "+91 93399 88999 / +91 79801 47044 / +91 94770 06681";

export interface ContactPolicy {
  isWestBengal: boolean;
  primaryPhone: string;
  primaryTel: string;
  phones: readonly string[];
  phoneDisplay: string;
  whatsappPhone: string;
  whatsappDigits: string;
  ownerDesk: string;
  assignedOwner: string;
  ownerEmail: string;
}

const WB_STATE_EXACT_VALUES = new Set([
  "west bengal",
  "west-bengal",
  "westbengal",
  "wb",
  "w.b.",
  "paschim banga",
  "paschimbanga",
  "pashchim banga",
  "west bengal (wb)",
]);

const WB_EXACT_CITY_SLUGS = new Set([
  "kolkata",
  "calcutta",
  "barrackpore",
  "barrackpur",
  "barakpur",
  "barrackpur-ii",
  "barackpur-ii",
  "barasat",
  "basirhat",
  "bangaon",
  "bongaon",
  "bhatpara",
  "kamarhati",
  "panihati",
  "baranagar",
  "titagarh",
  "khardah",
  "khardaha",
  "naihati",
  "halisahar",
  "kanchrapara",
  "dum-dum",
  "south-dumdum",
  "north-dumdum",
  "bidhannagar",
  "salt-lake",
  "salt-lake-sector-v",
  "sector-v",
  "new-town",
  "rajarhat",
  "madhyamgram",
  "habra",
  "ashoknagar",
  "north-24-parganas",
  "north-twenty-four-parganas",
  "south-24-parganas",
  "south-twenty-four-parganas",
  "howrah",
  "haora",
  "uluberia",
  "dhulagarh",
  "sankrail",
  "bally",
  "domjur",
  "hooghly",
  "hugli",
  "hugli-and-chinsurah",
  "chinsurah",
  "serampore",
  "shrirampur",
  "chandannagar",
  "dankuni",
  "singur",
  "uttarpara",
  "konnagar",
  "rishra",
  "bhadrakali",
  "bhadreswar",
  "bansberia",
  "tribeni",
  "champdani",
  "arambag",
  "tarakeswar",
  "kalyani",
  "nadia",
  "krishnanagar",
  "ranaghat",
  "santipur",
  "nabadwip",
  "chakdaha",
  "haldia",
  "tamluk",
  "contai",
  "kanthi",
  "egra",
  "purba-medinipur",
  "east-midnapore",
  "kharagpur",
  "medinipur",
  "midnapore",
  "paschim-medinipur",
  "west-midnapore",
  "jhargram",
  "bankura",
  "bishnupur",
  "purulia",
  "durgapur",
  "asansol",
  "raniganj",
  "andal",
  "panagarh",
  "jamuria",
  "kulti",
  "burnpur",
  "bardhaman",
  "burdwan",
  "purba-bardhaman",
  "paschim-bardhaman",
  "kalna",
  "katwa",
  "memari",
  "birbhum",
  "suri",
  "bolpur",
  "shantiniketan",
  "rampurhat",
  "sainthia",
  "murshidabad",
  "baharampur",
  "berhampore",
  "jangipur",
  "jiaganj",
  "malda",
  "english-bazar",
  "old-malda",
  "raiganj",
  "uttar-dinajpur",
  "balurghat",
  "dakshin-dinajpur",
  "siliguri",
  "darjeeling",
  "darjiling",
  "kalimpong",
  "kurseong",
  "mirik",
  "jalpaiguri",
  "alipurduar",
  "cooch-behar",
  "koch-bihar",
  "dinhata",
  "mathabhanga",
  "islampur",
  "falta",
  "bantala",
  "baruipur",
  "diamond-harbour",
  "kakdwip",
  "canning",
  "sonarpur",
  "rajpur-sonarpur",
  "maheshtala",
  "budge-budge",
  "pujali",
  "jaynagar",
  "basanti",
  "bhangar",
  "joka",
  "behala",
  "tollygunge",
  "jadavpur",
  "kasba",
  "ballygunge",
  "park-street",
  "esplanade",
  "alipore",
  "taratala",
  "garden-reach",
  "kiderpore",
  "khidirpur",
  "shyamnagar",
  "ichapur",
  "garulia",
  "jagaddal",
  "dakshineswar",
  "belgharia",
  "sodepur",
  "agarpara",
  "dunlop",
  "garia",
  "narendrapur",
  "barrackpore-cantonment",
]);

function normalizeToken(value?: string | null): string {
  if (!value || typeof value !== "string") return "";
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function toSlug(value?: string | null): string {
  if (!value || typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function isStrictlyWestBengal(
  stateOrCity?: string | null,
  cityFallback?: string | null
): boolean {
  const sNorm = normalizeToken(stateOrCity);
  const sSlug = toSlug(stateOrCity);

  if (sNorm) {
    if (WB_STATE_EXACT_VALUES.has(sNorm) || WB_STATE_EXACT_VALUES.has(sSlug)) {
      return true;
    }
    if (WB_EXACT_CITY_SLUGS.has(sSlug)) {
      return true;
    }
  }

  if (cityFallback) {
    const cNorm = normalizeToken(cityFallback);
    const cSlug = toSlug(cityFallback);
    const isStateEmptyOrGeneric =
      !sNorm || sNorm === "india" || sNorm === "in" || sNorm === "unknown" || sNorm === "pan-india";
    if (isStateEmptyOrGeneric) {
      if (WB_STATE_EXACT_VALUES.has(cNorm) || WB_EXACT_CITY_SLUGS.has(cSlug)) {
        return true;
      }
    }
  }

  return false;
}

export function getContactPolicy(
  stateOrCity?: string | null,
  cityFallback?: string | null
): ContactPolicy {
  const isWB = isStrictlyWestBengal(stateOrCity, cityFallback);
  if (isWB) {
    const wbDisplay = process.env.WB_CONTACT_PHONE || WB_PHONE_DISPLAY;
    const wbPrimary = wbDisplay.split("/")[0]?.trim() || WB_PRIMARY_PHONE;
    return {
      isWestBengal: true,
      primaryPhone: wbPrimary,
      primaryTel: wbPrimary.replace(/[^+\d]/g, ""),
      phones: WB_PHONES,
      phoneDisplay: wbDisplay,
      whatsappPhone: GLOBAL_WHATSAPP_PHONE,
      whatsappDigits: GLOBAL_WHATSAPP_DIGITS,
      ownerDesk: "West Bengal Registered HQ Desk (Barrackpore)",
      assignedOwner: "Debabrata Sen",
      ownerEmail: "enterprise.east@advancecorporatesecurity.com",
    };
  }

  const natPhone = process.env.NATIONAL_CONTACT_PHONE || NATIONAL_PRIMARY_PHONE;
  const waDigits =
    (process.env.ALERT_WHATSAPP_TO || GLOBAL_WHATSAPP_DIGITS).replace(/\D/g, "") ||
    GLOBAL_WHATSAPP_DIGITS;

  return {
    isWestBengal: false,
    primaryPhone: natPhone,
    primaryTel: natPhone.replace(/[^+\d]/g, ""),
    phones: [natPhone],
    phoneDisplay: natPhone,
    whatsappPhone: GLOBAL_WHATSAPP_PHONE,
    whatsappDigits: waDigits,
    ownerDesk: "National & South Operations Desk (+91 93314 88999)",
    assignedOwner: "National Operations Desk",
    ownerEmail: "admin@advancecorporatesecurity.com",
  };
}
