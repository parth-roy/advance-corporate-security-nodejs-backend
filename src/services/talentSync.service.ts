import crypto from "crypto";
import {
  TalentProfile,
  TalentSyncEvent,
  TalentSyncOutbox,
  VerificationStatus,
} from "../models/TalentProfile.model";
import { AdminEmployee } from "../models/admin/AdminCore.model";

const MM_WEBHOOK_URL = process.env.MM_SYNC_WEBHOOK_URL || "";
const SYNC_SECRET = process.env.TALENT_SYNC_SECRET || "";
const HMAC_MAX_SKEW_MS = 5 * 60 * 1000;

export interface CanonicalTalentPayload {
  talentId: string;
  phoneHash?: string | null;
  phonePrivate?: string | null;
  emailPrivate?: string | null;
  displayName: string;
  maskedName: string;
  primaryCategory: string;
  categories: string[];
  city: string;
  state: string;
  lat?: number | null;
  lng?: number | null;
  verificationStatus: VerificationStatus;
  onboardingStatus: "ACTIVE" | "PENDING" | "INACTIVE";
  publicConsentStatus: "PENDING" | "GRANTED" | "WITHDRAWN";
  availabilityStatus: "AVAILABLE" | "BUSY" | "OFFLINE" | "DEPLOYED";
  isPublicVisible: boolean;
  experienceBand?: string | null;
  languages: string[];
  originProvenance: Array<{
    sourceSystem: "ACS" | "MM";
    sourceTable: string;
    sourceId: string;
    importedAt: string;
  }>;
  version: number;
  deletedAt?: string | null;
  updatedAt?: string;
}

export function normalizeIndianPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
    return digits.slice(1);
  }
  return null;
}

export function hashPhone(normalizedPhone?: string | null): string | null {
  if (!normalizedPhone) return null;
  const salt = process.env.TALENT_PHONE_HASH_SALT || "parther-unified-talent-v1";
  return crypto.createHash("sha256").update(`${salt}:${normalizedPhone}`).digest("hex");
}

export function deterministicTalentId(seed: string): string {
  const hex = crypto.createHash("sha256").update(`talent:${seed}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function maskDisplayName(rawName?: string | null): string {
  const cleaned = String(rawName || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "Verified Candidate";
  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  }
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${first} ${lastInitial}.`;
}

export function toSlug(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeCategory(raw?: string | null): string {
  const val = String(raw || "").trim();
  if (!val) return "Security Guard";
  const low = val.toLowerCase();
  if (low.includes("security") || low.includes("guard") || low.includes("bouncer")) return "Security Guard";
  if (low.includes("housekeep") || low.includes("clean") || low.includes("maid") || low.includes("sweeper")) return "Housekeeping";
  if (low.includes("electric")) return "Electrician";
  if (low.includes("plumb")) return "Plumber";
  if (low.includes("welder") || low.includes("weld")) return "Welder";
  if (low.includes("fitter") || low.includes("mechan") || low.includes("turner") || low.includes("machinist")) return "Fitter & Mechanic";
  if (low.includes("ac ") || low.includes("hvac") || low.includes("refriger") || low.includes("appliance")) return "AC & Appliance Technician";
  if (low.includes("carpent")) return "Carpenter";
  if (low.includes("paint")) return "Painter";
  if (low.includes("driver") || low.includes("delivery") || low.includes("rider")) return "Driver & Delivery";
  if (low.includes("load") || low.includes("unload") || low.includes("warehouse") || low.includes("pack") || low.includes("helper") || low.includes("labour") || low.includes("labor")) return "Helper & Warehouse Staff";
  if (low.includes("supervisor") || low.includes("officer") || low.includes("manager") || low.includes("field")) return "Site Supervisor";
  if (low.includes("office") || low.includes("peon") || low.includes("pantry") || low.includes("support")) return "Office Support Staff";
  if (low.includes("gardener") || low.includes("horticult")) return "Horticulture & Gardening";
  if (low.includes("mason") || low.includes("construct") || low.includes("civil")) return "Construction & Mason";
  if (low.includes("iti")) return "ITI Technician";
  return val
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 48);
}

export function isTestOrFixtureEmployee(emp: { empCode?: string; fullName?: string; siteName?: string }): boolean {
  const code = String(emp.empCode || "").toUpperCase();
  const site = String(emp.siteName || "").toUpperCase();
  const name = String(emp.fullName || "").toUpperCase();
  if (code.startsWith("QA-") || code.includes("TEST") || site.startsWith("QA-") || site.includes("QA-") || name.includes("QA ")) return true;
  if (site.includes("NF2T") || code.includes("NF2T") || name.includes("NF2T")) return true;
  return false;
}

function inferLocationFromSite(siteName?: string | null): { city: string; state: string } {
  const s = String(siteName || "").trim();
  const low = s.toLowerCase();
  if (low.includes("titagarh") || low.includes("barrackpore") || low.includes("kolkata") || low.includes("fssai") || low.includes("msme")) {
    return { city: low.includes("titagarh") ? "Titagarh" : "Kolkata", state: "West Bengal" };
  }
  if (low.includes("sri city") || low.includes("tada") || low.includes("tirupati")) {
    return { city: "Sri City", state: "Andhra Pradesh" };
  }
  if (low.includes("bengaluru") || low.includes("bangalore")) return { city: "Bengaluru", state: "Karnataka" };
  if (low.includes("pune")) return { city: "Pune", state: "Maharashtra" };
  if (low.includes("mumbai")) return { city: "Mumbai", state: "Maharashtra" };
  return { city: "Unspecified", state: "Unspecified" };
}

export function signSyncPayload(bodyStr: string, timestamp: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${bodyStr}`).digest("hex");
}

export function verifySyncSignature(
  bodyStr: string,
  timestamp: string | undefined,
  signature: string | undefined,
  secret: string | undefined
): { ok: boolean; reason?: string } {
  if (!secret) return { ok: false, reason: "Sync secret not configured on server" };
  if (!timestamp || !signature) return { ok: false, reason: "Missing sync timestamp or signature headers" };
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > HMAC_MAX_SKEW_MS) {
    return { ok: false, reason: "Sync timestamp expired or invalid" };
  }
  const expected = signSyncPayload(bodyStr, timestamp, secret);
  try {
    const a = Buffer.from(signature, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: "Invalid HMAC signature" };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Malformed signature header" };
  }
}

export function serializePublicTalentCard(doc: any) {
  const safeName = doc.publicConsentStatus === "GRANTED" ? doc.displayName : doc.maskedName;
  const verificationLabelMap: Record<string, string> = {
    KYC_VERIFIED: "KYC Verified",
    PAYROLL_ACTIVE: "Verified & Active",
    DOCS_SUBMITTED: "Docs Submitted",
    UNVERIFIED: "Registered",
  };
  return {
    talentId: doc.talentId,
    displayName: safeName,
    primaryCategory: doc.primaryCategory,
    categories: doc.categories?.length ? doc.categories : [doc.primaryCategory],
    city: doc.city || "Unspecified",
    state: doc.state || "Unspecified",
    verificationStatus: doc.verificationStatus,
    verificationLabel: verificationLabelMap[doc.verificationStatus] || "Registered",
    availabilityStatus: doc.availabilityStatus,
    experienceBand: doc.experienceBand || null,
    languages: doc.languages || [],
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt || null,
  };
}

async function dispatchOutboxEvent(outboxId: string): Promise<void> {
  if (!MM_WEBHOOK_URL || !SYNC_SECRET) {
    return;
  }
  const entry = await TalentSyncOutbox.findById(outboxId);
  if (!entry || entry.status === "SENT") return;

  const bodyStr = JSON.stringify({
    eventId: entry.eventId,
    source: "ACS",
    eventType: entry.eventType,
    talentId: entry.talentId,
    payload: entry.payload,
  });
  const ts = String(Date.now());
  const sig = signSyncPayload(bodyStr, ts, SYNC_SECRET);

  try {
    const resp = await fetch(MM_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Talent-Sync-Source": "ACS",
        "X-Talent-Sync-Timestamp": ts,
        "X-Talent-Sync-Signature": sig,
      },
      body: bodyStr,
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) throw new Error(`Partner webhook returned HTTP ${resp.status}`);
    entry.status = "SENT";
    entry.attempts += 1;
    entry.sentAt = new Date();
    entry.lastError = null;
    await entry.save();
  } catch (err: any) {
    entry.attempts += 1;
    entry.status = entry.attempts >= 6 ? "DEAD_LETTER" : "FAILED";
    entry.lastError = String(err?.message || "Webhook failed").slice(0, 500);
    entry.nextAttemptAt = new Date(Date.now() + Math.min(60, Math.pow(2, entry.attempts)) * 60 * 1000);
    await entry.save();
  }
}

export async function syncAdminEmployeeToTalent(
  employeeId: string,
  forceDelete = false
): Promise<void> {
  try {
    const emp: any = forceDelete
      ? null
      : await AdminEmployee.findById(employeeId).lean();

    if (!forceDelete && (!emp || isTestOrFixtureEmployee(emp))) {
      return;
    }

    const sourceSeed = `acs:admin_employees:${employeeId}`;
    const normalizedPhone = emp ? normalizeIndianPhone(emp.mobile) : null;
    const phoneHash = hashPhone(normalizedPhone);

    const existing = await TalentProfile.findOne(
      phoneHash
        ? { $or: [{ phoneHash }, { talentId: deterministicTalentId(sourceSeed) }] }
        : { talentId: deterministicTalentId(sourceSeed) }
    ).select("+phonePrivate +emailPrivate +originProvenance");

    const talentId =
      existing?.talentId ||
      deterministicTalentId(phoneHash ? `phone:${phoneHash}` : sourceSeed);

    const isActive = !forceDelete && emp && emp.status !== "LEFT";
    const loc = emp ? inferLocationFromSite(emp.siteName) : { city: "Unspecified", state: "Unspecified" };
    const category = normalizeCategory(emp?.serviceCategory || emp?.designation || "Security Guard");
    const categories = Array.from(
      new Set([...(existing?.categories || []), category].filter(Boolean))
    ).slice(0, 10);

    const rawName = String(emp?.fullName || existing?.displayName || "Verified Professional").trim();
    const maskedName = maskDisplayName(rawName);
    const nextVersion = (existing?.version || 0) + 1;

    const existingProv = Array.isArray(existing?.originProvenance) ? [...existing.originProvenance] : [];
    const alreadyProv = existingProv.some(
      (p: any) =>
        p.sourceSystem === "ACS" &&
        p.sourceTable === "admin_employees" &&
        p.sourceId === String(employeeId)
    );
    if (!alreadyProv) {
      existingProv.push({
        sourceSystem: "ACS",
        sourceTable: "admin_employees",
        sourceId: String(employeeId),
        importedAt: new Date().toISOString(),
      });
    }

    const updated = await TalentProfile.findOneAndUpdate(
      { talentId },
      {
        $set: {
          phoneHash: phoneHash || existing?.phoneHash || null,
          phonePrivate: normalizedPhone || existing?.phonePrivate || null,
          emailPrivate: emp?.email || existing?.emailPrivate || null,
          displayName: rawName,
          maskedName,
          primaryCategory: category,
          categories,
          city: loc.city !== "Unspecified" ? loc.city : existing?.city || "Unspecified",
          state: loc.state !== "Unspecified" ? loc.state : existing?.state || "Unspecified",
          verificationStatus:
            existing?.verificationStatus === "KYC_VERIFIED"
              ? "KYC_VERIFIED"
              : isActive
                ? "PAYROLL_ACTIVE"
                : existing?.verificationStatus || "UNVERIFIED",
          onboardingStatus: isActive ? "ACTIVE" : "INACTIVE",
          publicConsentStatus: existing?.publicConsentStatus || "PENDING",
          availabilityStatus: isActive ? "DEPLOYED" : "OFFLINE",
          isPublicVisible: Boolean(isActive),
          originProvenance: existingProv,
          version: nextVersion,
          deletedAt: isActive ? null : new Date(),
        },
      },
      { upsert: true, new: true }
    ).select("+phonePrivate +emailPrivate +originProvenance");

    const eventId = `acs-${crypto.randomUUID()}`;
    const eventType = isActive ? "TALENT_UPSERT" : "TALENT_DELETE";
    const outbox = await TalentSyncOutbox.create({
      eventId,
      talentId: updated.talentId,
      eventType,
      target: "MM",
      status: "PENDING",
      payload: {
        talentId: updated.talentId,
        phoneHash: updated.phoneHash,
        phonePrivate: updated.phonePrivate,
        emailPrivate: updated.emailPrivate,
        displayName: updated.displayName,
        maskedName: updated.maskedName,
        primaryCategory: updated.primaryCategory,
        categories: updated.categories,
        city: updated.city,
        state: updated.state,
        verificationStatus: updated.verificationStatus,
        onboardingStatus: updated.onboardingStatus,
        publicConsentStatus: updated.publicConsentStatus,
        availabilityStatus: updated.availabilityStatus,
        isPublicVisible: updated.isPublicVisible,
        languages: updated.languages || [],
        originProvenance: updated.originProvenance || [],
        version: updated.version,
        deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });

    dispatchOutboxEvent(String(outbox._id)).catch(() => {});
  } catch (err) {
    console.warn("[TalentSync] Failed to sync ACS employee:", err);
  }
}

export async function ingestInboundSyncEvent(input: {
  eventId: string;
  source: "ACS" | "MM";
  eventType: "TALENT_UPSERT" | "TALENT_DELETE";
  talentId: string;
  payload: CanonicalTalentPayload;
}): Promise<{ status: string; talentId: string }> {
  const seen = await TalentSyncEvent.findOne({ eventId: input.eventId }).lean();
  if (seen) return { status: "DUPLICATE_IGNORED", talentId: input.talentId };

  const incoming = input.payload;
  const incomingVersion = Number(incoming.version || 1);

  const existing = await TalentProfile.findOne({
    $or: [
      { talentId: input.talentId },
      ...(incoming.phoneHash ? [{ phoneHash: incoming.phoneHash }] : []),
    ],
  }).select("+phonePrivate +emailPrivate +originProvenance");

  if (existing && existing.version > incomingVersion) {
    await TalentSyncEvent.create({
      eventId: input.eventId,
      source: input.source,
      talentId: existing.talentId,
      eventType: input.eventType,
      version: incomingVersion,
      status: "SKIPPED_STALE",
      note: `Existing version ${existing.version} > incoming ${incomingVersion}`,
    });
    return { status: "SKIPPED_STALE", talentId: existing.talentId };
  }

  const canonicalId = existing?.talentId || input.talentId;
  const isDelete = input.eventType === "TALENT_DELETE" || Boolean(incoming.deletedAt);

  await TalentProfile.findOneAndUpdate(
    { talentId: canonicalId },
    {
      $set: {
        phoneHash: incoming.phoneHash || existing?.phoneHash || null,
        phonePrivate: incoming.phonePrivate || existing?.phonePrivate || null,
        emailPrivate: incoming.emailPrivate || existing?.emailPrivate || null,
        displayName: incoming.displayName || existing?.displayName || "Registered Worker",
        maskedName:
          incoming.maskedName ||
          maskDisplayName(incoming.displayName || existing?.displayName),
        primaryCategory: incoming.primaryCategory || existing?.primaryCategory || "General Worker",
        categories: incoming.categories?.length
          ? incoming.categories
          : existing?.categories || ["General Worker"],
        city:
          incoming.city && incoming.city !== "Unspecified"
            ? incoming.city
            : existing?.city || "Unspecified",
        state:
          incoming.state && incoming.state !== "Unspecified"
            ? incoming.state
            : existing?.state || "Unspecified",
        lat: incoming.lat ?? existing?.lat ?? null,
        lng: incoming.lng ?? existing?.lng ?? null,
        verificationStatus: incoming.verificationStatus || existing?.verificationStatus || "UNVERIFIED",
        onboardingStatus: isDelete ? "INACTIVE" : incoming.onboardingStatus || "ACTIVE",
        publicConsentStatus: incoming.publicConsentStatus || existing?.publicConsentStatus || "PENDING",
        availabilityStatus: isDelete ? "OFFLINE" : incoming.availabilityStatus || "AVAILABLE",
        isPublicVisible: isDelete ? false : Boolean(incoming.isPublicVisible),
        experienceBand: incoming.experienceBand ?? existing?.experienceBand ?? null,
        languages: incoming.languages?.length ? incoming.languages : existing?.languages || [],
        originProvenance: incoming.originProvenance?.length
          ? incoming.originProvenance
          : existing?.originProvenance || [],
        version: incomingVersion,
        deletedAt: isDelete ? new Date() : null,
      },
    },
    { upsert: true, new: true }
  );

  await TalentSyncEvent.create({
    eventId: input.eventId,
    source: input.source,
    talentId: canonicalId,
    eventType: input.eventType,
    version: incomingVersion,
    status: "PROCESSED",
  });

  return { status: "PROCESSED", talentId: canonicalId };
}

export async function getChangesSince(sinceIso: string | undefined, limitRaw: number) {
  const limit = Math.min(200, Math.max(1, Number(limitRaw) || 50));
  const sinceDate = sinceIso ? new Date(sinceIso) : new Date(0);
  const validSince = Number.isNaN(sinceDate.getTime()) ? new Date(0) : sinceDate;

  const rows = await TalentProfile.find({ updatedAt: { $gt: validSince } })
    .select("+phonePrivate +emailPrivate +originProvenance")
    .sort({ updatedAt: 1 })
    .limit(limit)
    .lean();

  return {
    items: rows.map((r: any) => ({
      talentId: r.talentId,
      phoneHash: r.phoneHash,
      phonePrivate: r.phonePrivate,
      emailPrivate: r.emailPrivate,
      displayName: r.displayName,
      maskedName: r.maskedName,
      primaryCategory: r.primaryCategory,
      categories: r.categories,
      city: r.city,
      state: r.state,
      lat: r.lat,
      lng: r.lng,
      verificationStatus: r.verificationStatus,
      onboardingStatus: r.onboardingStatus,
      publicConsentStatus: r.publicConsentStatus,
      availabilityStatus: r.availabilityStatus,
      isPublicVisible: r.isPublicVisible,
      experienceBand: r.experienceBand,
      languages: r.languages,
      originProvenance: r.originProvenance || [],
      version: r.version,
      deletedAt: r.deletedAt ? new Date(r.deletedAt).toISOString() : null,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
    })),
    nextCursor:
      rows.length > 0 && rows[rows.length - 1].updatedAt
        ? new Date(rows[rows.length - 1].updatedAt).toISOString()
        : validSince.toISOString(),
    hasMore: rows.length === limit,
  };
}
