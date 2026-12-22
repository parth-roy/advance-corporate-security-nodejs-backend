import { Router, Request, Response, NextFunction } from "express";
import { TalentProfile } from "../models/TalentProfile.model";
import { Inquiry } from "../models/Inquiry.model";
import {
  getChangesSince,
  ingestInboundSyncEvent,
  serializePublicTalentCard,
  toSlug,
  verifySyncSignature,
} from "../services/talentSync.service";

const INDEXABLE_THRESHOLD = 10;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeSimpleRateLimiter(windowMs: number, max: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const rec = hits.get(key);
    if (!rec || now > rec.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    rec.count += 1;
    if (rec.count > max) {
      res.status(429).json({
        success: false,
        message: "Too many requests, please try again later.",
      });
      return;
    }
    next();
  };
}

export const talentRouter = Router();
const publicReadLimiter = makeSimpleRateLimiter(15 * 60 * 1000, 120);
const inquiryLimiter = makeSimpleRateLimiter(15 * 60 * 1000, 15);

// GET /api/talent
talentRouter.get("/", publicReadLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 18));
    const skip = (page - 1) * limit;

    const filter: Record<string, any> = {
      isPublicVisible: true,
      deletedAt: null,
    };

    const state = typeof req.query.state === "string" ? req.query.state.replace(/-/g, " ").trim() : "";
    const city = typeof req.query.city === "string" ? req.query.city.replace(/-/g, " ").trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.replace(/-/g, " ").trim() : "";
    const verificationStatus =
      typeof req.query.verificationStatus === "string" ? req.query.verificationStatus.trim().toUpperCase() : "";
    const availability =
      typeof req.query.availability === "string" ? req.query.availability.trim().toUpperCase() : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    if (state && state.toLowerCase() !== "all") {
      filter.state = new RegExp(escapeRegex(state), "i");
    }
    if (city && city.toLowerCase() !== "all") {
      filter.city = new RegExp(escapeRegex(city), "i");
    }
    if (category && category.toLowerCase() !== "all") {
      const catRe = new RegExp(escapeRegex(category), "i");
      filter.$or = [{ primaryCategory: catRe }, { categories: catRe }];
    }
    if (verificationStatus && verificationStatus !== "ALL") {
      filter.verificationStatus = verificationStatus;
    }
    if (availability && availability !== "ALL") {
      filter.availabilityStatus = availability;
    }
    if (search) {
      const sRe = new RegExp(escapeRegex(search), "i");
      const searchCond = [
        { maskedName: sRe },
        { primaryCategory: sRe },
        { city: sRe },
        { state: sRe },
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
        delete filter.$or;
      } else {
        filter.$or = searchCond;
      }
    }

    const [rows, total, verifiedCount] = await Promise.all([
      TalentProfile.find(filter)
        .select(
          "talentId displayName maskedName primaryCategory categories city state verificationStatus publicConsentStatus availabilityStatus experienceBand languages updatedAt"
        )
        .sort({ verificationStatus: 1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TalentProfile.countDocuments(filter),
      TalentProfile.countDocuments({
        ...filter,
        verificationStatus: { $in: ["KYC_VERIFIED", "PAYROLL_ACTIVE"] },
      }),
    ]);

    res.json({
      success: true,
      data: {
        items: rows.map(serializePublicTalentCard),
        total,
        verifiedCount,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        indexable: total >= INDEXABLE_THRESHOLD,
        indexableThreshold: INDEXABLE_THRESHOLD,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/talent/facets
talentRouter.get("/facets", publicReadLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await TalentProfile.find({ isPublicVisible: true, deletedAt: null })
      .select("state city primaryCategory verificationStatus")
      .lean();

    const stateCounts = new Map<string, number>();
    const cityCounts = new Map<string, { city: string; state: string; count: number }>();
    const categoryCounts = new Map<string, number>();
    const verificationCounts = new Map<string, number>();

    for (const r of rows as any[]) {
      const st = String(r.state || "Unspecified").trim();
      const ct = String(r.city || "Unspecified").trim();
      const cat = String(r.primaryCategory || "General Worker").trim();
      const ver = String(r.verificationStatus || "UNVERIFIED");

      stateCounts.set(st, (stateCounts.get(st) || 0) + 1);
      categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      verificationCounts.set(ver, (verificationCounts.get(ver) || 0) + 1);

      const cityKey = `${toSlug(st)}::${toSlug(ct)}`;
      const prev = cityCounts.get(cityKey);
      if (prev) prev.count += 1;
      else cityCounts.set(cityKey, { city: ct, state: st, count: 1 });
    }

    res.json({
      success: true,
      data: {
        total: rows.length,
        verifiedTotal:
          (verificationCounts.get("KYC_VERIFIED") || 0) +
          (verificationCounts.get("PAYROLL_ACTIVE") || 0),
        states: Array.from(stateCounts.entries())
          .filter(([name]) => name !== "Unspecified")
          .map(([name, count]) => ({ name, slug: toSlug(name), count }))
          .sort((a, b) => b.count - a.count),
        cities: Array.from(cityCounts.values())
          .filter((c) => c.state !== "Unspecified" && c.city !== "Unspecified")
          .map((c) => ({
            city: c.city,
            state: c.state,
            citySlug: toSlug(c.city),
            stateSlug: toSlug(c.state),
            count: c.count,
            indexable: c.count >= INDEXABLE_THRESHOLD,
          }))
          .sort((a, b) => b.count - a.count),
        categories: Array.from(categoryCounts.entries())
          .map(([name, count]) => ({ name, slug: toSlug(name), count }))
          .sort((a, b) => b.count - a.count),
        verificationBreakdown: Object.fromEntries(verificationCounts.entries()),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/talent/sitemap-data
talentRouter.get("/sitemap-data", publicReadLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await TalentProfile.find({ isPublicVisible: true, deletedAt: null })
      .select("state city primaryCategory")
      .lean();

    const cityMap = new Map<string, { stateSlug: string; citySlug: string; state: string; city: string; count: number }>();
    const comboMap = new Map<string, { stateSlug: string; citySlug: string; categorySlug: string; count: number }>();

    for (const r of rows as any[]) {
      if (!r.state || !r.city || r.state === "Unspecified" || r.city === "Unspecified") continue;
      const stateSlug = toSlug(r.state);
      const citySlug = toSlug(r.city);
      const categorySlug = toSlug(r.primaryCategory || "general-worker");

      const cKey = `${stateSlug}/${citySlug}`;
      const prevC = cityMap.get(cKey);
      if (prevC) prevC.count += 1;
      else cityMap.set(cKey, { stateSlug, citySlug, state: r.state, city: r.city, count: 1 });

      const kKey = `${stateSlug}/${citySlug}/${categorySlug}`;
      const prevK = comboMap.get(kKey);
      if (prevK) prevK.count += 1;
      else comboMap.set(kKey, { stateSlug, citySlug, categorySlug, count: 1 });
    }

    res.json({
      success: true,
      data: {
        threshold: INDEXABLE_THRESHOLD,
        totalProfiles: rows.length,
        cities: Array.from(cityMap.values())
          .filter((c) => c.count >= INDEXABLE_THRESHOLD)
          .sort((a, b) => b.count - a.count),
        combos: Array.from(comboMap.values())
          .filter((c) => c.count >= INDEXABLE_THRESHOLD)
          .sort((a, b) => b.count - a.count),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/talent/inquiry
talentRouter.post("/inquiry", inquiryLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      requesterName,
      requesterPhone,
      companyName,
      city,
      state,
      category,
      talentId,
      workersNeeded,
      notes,
    } = req.body || {};

    const name = String(requesterName || "").trim();
    const phone = String(requesterPhone || "").replace(/\D/g, "").slice(-10);

    if (name.length < 2) {
      res.status(400).json({ success: false, message: "Please enter your name." });
      return;
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      res.status(400).json({
        success: false,
        message: "Please enter a valid 10-digit Indian mobile number.",
      });
      return;
    }

    const year = new Date().getFullYear();
    const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
    const leadId = `TAL-${year}-${rand}`;

    const messageParts = [
      "Talent Directory Callback Request",
      talentId ? `Profile Ref: ${String(talentId).slice(0, 64)}` : null,
      notes ? String(notes).trim().slice(0, 500) : null,
    ].filter(Boolean);

    const inquiry = new Inquiry({
      leadId,
      name: name.slice(0, 120),
      organization: companyName ? String(companyName).trim().slice(0, 120) : undefined,
      email: "callback-only@advancecorporatesecurity.com",
      phone,
      service: category ? String(category).trim().slice(0, 80) : "Talent Directory Request",
      city: [city, state].filter(Boolean).join(", ").slice(0, 100) || "Unspecified",
      manpowerCount: Number(workersNeeded) > 0 ? Number(workersNeeded) : 1,
      message: messageParts.join(" | "),
      utmSource: "talent_database",
    });

    await inquiry.save();

    res.status(201).json({
      success: true,
      data: {
        id: String(inquiry._id),
        leadId,
        status: "RECEIVED",
        message: "Callback request received. Our operations desk will connect with you shortly.",
      },
    });
  } catch (err) {
    next(err);
  }
});

// ─── Internal HMAC-verified Sync Endpoints ───────────────────
export const talentInternalSyncRouter = Router();

function assertHmac(req: Request, res: Response): boolean {
  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const ts = req.header("X-Talent-Sync-Timestamp");
  const sig = req.header("X-Talent-Sync-Signature");
  const check = verifySyncSignature(rawBody, ts, sig, process.env.TALENT_SYNC_SECRET);
  if (!check.ok) {
    res.status(401).json({ success: false, message: check.reason || "Unauthorized sync request" });
    return false;
  }
  return true;
}

talentInternalSyncRouter.post("/events", async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!assertHmac(req, res)) return;
    const { eventId, source, eventType, talentId, payload } = req.body || {};
    if (!eventId || !talentId || !eventType || !payload) {
      res.status(400).json({ success: false, message: "Invalid sync event envelope" });
      return;
    }
    const result = await ingestInboundSyncEvent({
      eventId: String(eventId),
      source: source === "MM" ? "MM" : "ACS",
      eventType: eventType === "TALENT_DELETE" ? "TALENT_DELETE" : "TALENT_UPSERT",
      talentId: String(talentId),
      payload,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

talentInternalSyncRouter.get("/changes", async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!assertHmac(req, res)) return;
    const since = typeof req.query.since === "string" ? req.query.since : undefined;
    const limit = Number(req.query.limit) || 50;
    const data = await getChangesSince(since, limit);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
