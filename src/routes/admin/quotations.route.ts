import { Router, Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { AdminSite } from "../../models/admin/AdminCore.model";
import {
  AdminQuotation,
  IQuotationRateRow,
  QUOTATION_STATUSES,
  QUOTATION_TYPES,
  QuotationStatus,
  QuotationType,
} from "../../models/admin/AdminQuotation.model";
import { buildMonthlyQuotationDocxBuffer } from "../../services/quotationDocx.service";
import {
  buildPaginationMeta,
  escapeRegex,
  getParamId,
  logAdminActivity,
  parsePaginationParams,
  serializeDoc,
  stripMetaFields,
  todayIso,
} from "./helpers";

export const quotationsAdminRouter = Router();

const MONTH_NAMES_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function formatDateLabel(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = MONTH_NAMES_FULL[monthIdx] || "January";
  return `${day} ${monthName} ${year}`;
}

async function generateNextQuotationNo(isoDate?: string): Promise<string> {
  const cleanDate = typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : todayIso();
  const y = cleanDate.slice(0, 4);
  const mmdd = cleanDate.slice(5, 7) + cleanDate.slice(8, 10);
  const prefix = `ACS/QTN/WB/${y}-${mmdd}-`;
  const existing = await AdminQuotation.find({
    quotationNo: new RegExp(`^${escapeRegex(prefix)}\\d+$`, "i"),
  })
    .select("quotationNo")
    .lean();

  let maxSeq = 0;
  for (const row of existing) {
    const tail = String(row.quotationNo || "").slice(prefix.length);
    const num = Number.parseInt(tail, 10);
    if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
  }
  return `${prefix}${String(maxSeq + 1).padStart(2, "0")}`;
}

function sanitizeRateItems(raw: unknown): IQuotationRateRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const serviceName = String(rec.serviceName || "").trim().slice(0, 160);
      const dutyLine1 = String(rec.dutyLine1 || "12 hours/day").trim().slice(0, 120);
      const dutyLine2 = String(rec.dutyLine2 || "30 days/month").trim().slice(0, 120);
      const monthlyRateText = String(rec.monthlyRateText || "").trim().slice(0, 160);
      const rateAmount = Number(rec.rateAmount ?? 0);
      const rateUnit = String(rec.rateUnit || "per person/month").trim().slice(0, 80);
      return {
        serviceName,
        dutyLine1,
        dutyLine2,
        monthlyRateText,
        rateAmount: Number.isFinite(rateAmount) && rateAmount >= 0 ? rateAmount : 0,
        rateUnit,
      };
    })
    .filter((r) => r.serviceName && r.monthlyRateText);
}

function sanitizeTerms(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((t) => String(t ?? "").trim()).filter(Boolean).slice(0, 20);
}

// ─── GET /api/admin/quotations/next-number ────────────────────
quotationsAdminRouter.get(
  "/next-number",
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const quotationDate =
        typeof req.query.quotationDate === "string" ? req.query.quotationDate.trim() : todayIso();
      const quotationNo = await generateNextQuotationNo(quotationDate);
      res.json({ success: true, data: { quotationNo } });
    } catch (err) {
      next(err);
    }
  }
);

// ─── GET /api/admin/quotations ────────────────────────────────
quotationsAdminRouter.get("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { quotationType, status, search } = req.query;
    const { page, limit, skip } = parsePaginationParams(req.query, 25, 200);
    const filter: Record<string, any> = {};

    if (typeof quotationType === "string" && (QUOTATION_TYPES as readonly string[]).includes(quotationType.toUpperCase())) {
      filter.quotationType = quotationType.toUpperCase();
    }
    if (typeof status === "string" && (QUOTATION_STATUSES as readonly string[]).includes(status.toUpperCase())) {
      filter.status = status.toUpperCase();
    }
    if (typeof search === "string" && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [
        { quotationNo: rx },
        { toName: rx },
        { siteName: rx },
        { workType: rx },
        { mobile: rx },
        { email: rx },
      ];
    }

    const [items, total, counts] = await Promise.all([
      AdminQuotation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AdminQuotation.countDocuments(filter),
      AdminQuotation.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    const statusSummary = {
      total,
      DRAFT: 0,
      SENT: 0,
      ACCEPTED: 0,
      REJECTED: 0,
    };
    for (const c of counts) {
      if (c._id && c._id in statusSummary) {
        (statusSummary as Record<string, number>)[c._id] = Number(c.count) || 0;
      }
    }

    res.json({
      success: true,
      count: items.length,
      pagination: buildPaginationMeta(page, limit, total),
      summary: statusSummary,
      data: items.map(serializeDoc),
    });
  } catch (err) {
    next(err);
  }
});

// ─── POST /api/admin/quotations/export-docx ───────────────────
// Allows exporting unsaved or edited quotation payload directly as an authentic .docx replica
quotationsAdminRouter.post(
  "/export-docx",
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = stripMetaFields(req.body);
      const qDate = String(body.quotationDate || todayIso()).trim();
      const buffer = buildMonthlyQuotationDocxBuffer({
        quotationNo: String(body.quotationNo || "ACS/QTN/WB/DRAFT").trim().toUpperCase(),
        dateLabel: String(body.dateLabel || formatDateLabel(qDate)).trim(),
        titleLine1: String(body.titleLine1 || "MANPOWER SUPPLY QUOTATION").trim(),
        titleLine2: String(body.titleLine2 || "QUOTATION").trim(),
        servicesHeadline: String(body.servicesHeadline || "SECURITY GUARD  |  SECURITY SUPERVISOR").trim(),
        toName: String(body.toName || "The Client").trim(),
        siteName: String(body.siteName || "Client Site").trim(),
        address: String(body.address || "").trim(),
        mobile: String(body.mobile || "").trim(),
        email: String(body.email || "").trim(),
        workType: String(body.workType || "Security Guard / Security Supervisor").trim(),
        dutyBasis: String(body.dutyBasis || "12 hours/day | 30 days/month").trim(),
        salutation: String(body.salutation || "Dear Sir / Madam,").trim(),
        introText: String(body.introText || "").trim(),
        rateItems: sanitizeRateItems(body.rateItems),
        gstNote: String(body.gstNote || "Extra as applicable, as per Government rules.").trim(),
        includedNote: String(body.includedNote || "Security compliance and service support as applicable.").trim(),
        terms: sanitizeTerms(body.terms),
        closingText: String(body.closingText || "We look forward to your confirmation.").trim(),
        signatoryOrg: String(body.signatoryOrg || "For ADVANCE CORPORATE SECURITY").trim(),
        signatoryLine: String(body.signatoryLine || "Jai Gopal Roy | Proprietor / Authorized Signatory").trim(),
      });

      const safeFile = String(body.quotationNo || "quotation")
        .replace(/[^A-Z0-9._-]+/gi, "-")
        .replace(/^-|-$/g, "");
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${safeFile || "ACS-Quotation"}.docx"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

// ─── GET /api/admin/quotations/:id ────────────────────────────
quotationsAdminRouter.get("/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = getParamId(req);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }
    const doc = await AdminQuotation.findById(id).lean();
    if (!doc) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }
    res.json({ success: true, data: serializeDoc(doc) });
  } catch (err) {
    next(err);
  }
});

// ─── GET /api/admin/quotations/:id/docx ───────────────────────
quotationsAdminRouter.get("/:id/docx", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = getParamId(req);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }
    const doc = await AdminQuotation.findById(id).lean();
    if (!doc) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }

    const buffer = buildMonthlyQuotationDocxBuffer({
      quotationNo: doc.quotationNo,
      dateLabel: doc.dateLabel,
      titleLine1: doc.titleLine1,
      titleLine2: doc.titleLine2,
      servicesHeadline: doc.servicesHeadline,
      toName: doc.toName,
      siteName: doc.siteName,
      address: doc.address,
      mobile: doc.mobile,
      email: doc.email,
      workType: doc.workType,
      dutyBasis: doc.dutyBasis,
      salutation: doc.salutation,
      introText: doc.introText,
      rateItems: doc.rateItems,
      gstNote: doc.gstNote,
      includedNote: doc.includedNote,
      terms: doc.terms,
      closingText: doc.closingText,
      signatoryOrg: doc.signatoryOrg,
      signatoryLine: doc.signatoryLine,
    });

    const safeFile = doc.quotationNo.replace(/[^A-Z0-9._-]+/gi, "-");
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${safeFile}.docx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// ─── POST /api/admin/quotations ───────────────────────────────
quotationsAdminRouter.post("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = stripMetaFields(req.body);
    const toName = String(body.toName || "").trim();
    const siteName = String(body.siteName || "").trim();
    const rateItems = sanitizeRateItems(body.rateItems);

    if (!toName || !siteName) {
      res.status(400).json({ success: false, message: "Required fields: toName and siteName" });
      return;
    }
    if (rateItems.length === 0) {
      res.status(400).json({ success: false, message: "At least one commercial rate row is required." });
      return;
    }

    const quotationDate = String(body.quotationDate || todayIso()).trim();
    const dateLabel = String(body.dateLabel || formatDateLabel(quotationDate)).trim();
    const rawQNo = String(body.quotationNo || "").trim().toUpperCase();
    const quotationNo = rawQNo || (await generateNextQuotationNo(quotationDate));

    const dup = await AdminQuotation.findOne({ quotationNo }).select("_id").lean();
    if (dup) {
      res.status(409).json({ success: false, message: `Quotation No "${quotationNo}" already exists.` });
      return;
    }

    const siteObj =
      typeof body.siteId === "string" && mongoose.Types.ObjectId.isValid(body.siteId)
        ? await AdminSite.findById(body.siteId).select("_id").lean()
        : await AdminSite.findOne({ siteName: new RegExp(`^${escapeRegex(siteName)}$`, "i") }).select("_id").lean();

    const typeRaw = String(body.quotationType || "MONTHLY").trim().toUpperCase();
    const quotationType: QuotationType = (QUOTATION_TYPES as readonly string[]).includes(typeRaw)
      ? (typeRaw as QuotationType)
      : "MONTHLY";
    const statusRaw = String(body.status || "DRAFT").trim().toUpperCase();
    const status: QuotationStatus = (QUOTATION_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as QuotationStatus)
      : "DRAFT";

    const created = await AdminQuotation.create({
      quotationType,
      quotationNo,
      quotationDate,
      dateLabel,
      titleLine1: String(body.titleLine1 || "MANPOWER SUPPLY QUOTATION").trim(),
      titleLine2: String(body.titleLine2 || "QUOTATION").trim(),
      servicesHeadline: String(
        body.servicesHeadline || rateItems.map((r) => r.serviceName.toUpperCase()).join("  |  ")
      ).trim(),
      toName,
      siteId: siteObj?._id ?? null,
      siteName,
      address: String(body.address || "").trim(),
      mobile: String(body.mobile || "").trim(),
      email: String(body.email || "").trim().toLowerCase(),
      workType: String(body.workType || rateItems.map((r) => r.serviceName).join(" / ")).trim(),
      dutyBasis: String(body.dutyBasis || "12 hours/day | 30 days/month").trim(),
      salutation: String(body.salutation || "Dear Sir / Madam,").trim(),
      introText: String(
        body.introText ||
          `Advance Corporate Security (ACS) is pleased to submit our quotation for manpower deployment at your ${siteName} site.`
      ).trim(),
      rateItems,
      gstNote: String(body.gstNote || "Extra as applicable, as per Government rules.").trim(),
      includedNote: String(
        body.includedNote || "Security compliance and service support as applicable."
      ).trim(),
      terms: sanitizeTerms(body.terms),
      closingText: String(body.closingText || "We look forward to your confirmation.").trim(),
      signatoryOrg: String(body.signatoryOrg || "For ADVANCE CORPORATE SECURITY").trim(),
      signatoryLine: String(
        body.signatoryLine || "Jai Gopal Roy | Proprietor / Authorized Signatory"
      ).trim(),
      status,
      notes: String(body.notes || "").trim(),
    });

    await logAdminActivity(
      "Quotation created",
      `Quotation ${created.quotationNo} created for ${created.toName} (${created.siteName}).`,
      "Billing"
    );

    res.status(201).json({
      success: true,
      message: "Quotation created successfully",
      data: serializeDoc(created),
    });
  } catch (err) {
    next(err);
  }
});

// ─── PATCH / PUT /api/admin/quotations/:id ────────────────────
const updateQuotationHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = getParamId(req);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }

    const updates = stripMetaFields(req.body);
    if (updates.rateItems !== undefined) {
      const cleanedRates = sanitizeRateItems(updates.rateItems);
      if (cleanedRates.length === 0) {
        res.status(400).json({ success: false, message: "At least one valid commercial rate row is required." });
        return;
      }
      updates.rateItems = cleanedRates;
    }
    if (updates.terms !== undefined) {
      updates.terms = sanitizeTerms(updates.terms);
    }
    if (updates.quotationNo !== undefined) {
      const cleanNo = String(updates.quotationNo || "").trim().toUpperCase();
      if (!cleanNo) {
        res.status(400).json({ success: false, message: "quotationNo cannot be empty" });
        return;
      }
      const conflict = await AdminQuotation.findOne({
        quotationNo: cleanNo,
        _id: { $ne: id },
      }).select("_id").lean();
      if (conflict) {
        res.status(409).json({ success: false, message: `Quotation No "${cleanNo}" already exists.` });
        return;
      }
      updates.quotationNo = cleanNo;
    }
    if (updates.status !== undefined) {
      const st = String(updates.status).trim().toUpperCase();
      if (!(QUOTATION_STATUSES as readonly string[]).includes(st)) {
        res.status(400).json({ success: false, message: `Invalid status "${updates.status}"` });
        return;
      }
      updates.status = st;
    }

    const updated = await AdminQuotation.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!updated) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }

    await logAdminActivity(
      "Quotation updated",
      `Updated quotation ${updated.quotationNo} (${updated.status}).`,
      "Billing"
    );

    res.json({
      success: true,
      message: "Quotation updated successfully",
      data: serializeDoc(updated),
    });
  } catch (err) {
    next(err);
  }
};

quotationsAdminRouter.patch("/:id", updateQuotationHandler);
quotationsAdminRouter.put("/:id", updateQuotationHandler);

// ─── DELETE /api/admin/quotations/:id ─────────────────────────
quotationsAdminRouter.delete("/:id", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = getParamId(req);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }
    const deleted = await AdminQuotation.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ success: false, message: "Quotation not found" });
      return;
    }

    await logAdminActivity(
      "Quotation deleted",
      `Deleted quotation ${deleted.quotationNo} (${deleted.siteName}).`,
      "Billing"
    );

    res.json({
      success: true,
      message: "Quotation deleted successfully",
      data: serializeDoc(deleted),
    });
  } catch (err) {
    next(err);
  }
});
