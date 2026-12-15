import { Router, Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import { AdminSite } from "../../models/admin/AdminCore.model";
import {
  AdminQuotation,
  BREAKDOWN_ROW_STYLES,
  BreakdownRowStyle,
  IQuotationBreakdownRow,
  IQuotationMetaField,
  IQuotationRateRow,
  QUOTATION_STATUSES,
  QUOTATION_TYPES,
  QuotationStatus,
  QuotationType,
} from "../../models/admin/AdminQuotation.model";
import { buildQuotationDocxBuffer } from "../../services/quotationDocx.service";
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

function sanitizeQuotationMetaFields(raw: unknown): IQuotationMetaField[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const id = String(rec.id || `field-${idx + 1}`).trim().slice(0, 80);
      const label = String(rec.label ?? "").trim().slice(0, 80);
      const value = String(rec.value ?? "").trim().slice(0, 320);
      const enabled = rec.enabled !== false;
      const fullWidth = Boolean(rec.fullWidth);
      return { id, label, value, enabled, fullWidth };
    })
    .filter((f) => f.label.length > 0 || f.value.length > 0)
    .slice(0, 30);
}

function sanitizeRoleColumns(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => String(c ?? "").trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 8);
}

function sanitizeBreakdownRows(raw: unknown): IQuotationBreakdownRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const particulars = String(rec.particulars || "").trim().slice(0, 200);
      const rateOrSlab = String(rec.rateOrSlab ?? "").trim().slice(0, 140);
      const amountText = String(rec.amountText ?? "").trim().slice(0, 80);
      const values = Array.isArray(rec.values)
        ? rec.values.map((v) => String(v ?? "").trim().slice(0, 80)).slice(0, 8)
        : [];
      const styleRaw = String(rec.rowStyle || "NORMAL").trim().toUpperCase();
      const rowStyle: BreakdownRowStyle = (BREAKDOWN_ROW_STYLES as readonly string[]).includes(styleRaw)
        ? (styleRaw as BreakdownRowStyle)
        : "NORMAL";
      return {
        particulars,
        rateOrSlab,
        amountText,
        values,
        rowStyle,
      };
    })
    .filter((r) => r.particulars.length > 0)
    .slice(0, 40);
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
    const typeFilter: Record<string, any> = {};

    if (typeof quotationType === "string" && (QUOTATION_TYPES as readonly string[]).includes(quotationType.toUpperCase())) {
      const cleanType = quotationType.toUpperCase();
      filter.quotationType = cleanType;
      typeFilter.quotationType = cleanType;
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
        { contactPerson: rx },
        { workType: rx },
        { mobile: rx },
        { email: rx },
      ];
    }

    const [items, total, counts] = await Promise.all([
      AdminQuotation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AdminQuotation.countDocuments(filter),
      AdminQuotation.aggregate([
        { $match: typeFilter },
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
      const qType = String(body.quotationType || "MONTHLY").trim().toUpperCase();
      const roleColumns = sanitizeRoleColumns(body.roleColumns);
      const breakdownRows = sanitizeBreakdownRows(body.breakdownRows);
      const buffer = buildQuotationDocxBuffer(qType, {
        quotationNo: String(body.quotationNo || "ACS/QTN/WB/DRAFT").trim().toUpperCase(),
        dateLabel: String(body.dateLabel || formatDateLabel(qDate)).trim(),
        titleLine1: String(body.titleLine1 || "MANPOWER SUPPLY QUOTATION").trim(),
        titleLine2: String(body.titleLine2 || "QUOTATION").trim(),
        servicesHeadline: String(
          body.servicesHeadline ||
            (qType === "SECURITY_GUARD"
              ? "SECURITY GUARD | MANPOWER DEPLOYMENT"
              : qType === "PER_DAY" && roleColumns.length > 0
                ? roleColumns.map((c) => c.replace(/\s+/g, " ").toUpperCase()).join(" | ")
                : "SECURITY GUARD  |  SECURITY SUPERVISOR")
        ).trim(),
        toName: String(body.toName || "The Client").trim(),
        siteName: String(body.siteName || "").trim(),
        address: String(body.address || "").trim(),
        contactPerson: String(body.contactPerson || "").trim(),
        mobile: String(body.mobile || "").trim(),
        email: String(body.email || "").trim(),
        headerMobile: String(body.headerMobile ?? "9831250270 / 9339988999").trim(),
        headerEmail: String(body.headerEmail ?? "advancedcorporatesecurityj@gmail.com").trim(),
        workType: String(body.workType || "Security Guard / Security Supervisor").trim(),
        dutyBasis: String(body.dutyBasis || "12 hours/day | 30 days/month").trim(),
        baseDuty: String(body.baseDuty || "").trim(),
        metaFields: Array.isArray(body.metaFields) ? sanitizeQuotationMetaFields(body.metaFields) : undefined,
        salutation: String(body.salutation || "Dear Sir / Madam,").trim(),
        introText: String(body.introText || "").trim(),
        rateItems: sanitizeRateItems(body.rateItems),
        roleColumns,
        breakdownRows,
        gstNote: String(body.gstNote || "Extra as applicable, as per Government rules.").trim(),
        quotedDailyRateNote: String(body.quotedDailyRateNote || "").trim(),
        monthlyBillingHeading: String(body.monthlyBillingHeading || "MONTHLY BILLING (26 DAYS):").trim(),
        monthlyBillingNote: String(body.monthlyBillingNote || "").trim(),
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

    const buffer = buildQuotationDocxBuffer(doc.quotationType, {
      quotationNo: doc.quotationNo,
      dateLabel: doc.dateLabel,
      titleLine1: doc.titleLine1,
      titleLine2: doc.titleLine2,
      servicesHeadline: doc.servicesHeadline,
      toName: doc.toName,
      siteName: doc.siteName,
      address: doc.address,
      contactPerson: doc.contactPerson,
      mobile: doc.mobile,
      email: doc.email,
      headerMobile: doc.headerMobile,
      headerEmail: doc.headerEmail,
      workType: doc.workType,
      dutyBasis: doc.dutyBasis,
      baseDuty: doc.baseDuty,
      metaFields: doc.metaFields,
      salutation: doc.salutation,
      introText: doc.introText,
      rateItems: doc.rateItems,
      roleColumns: doc.roleColumns,
      breakdownRows: doc.breakdownRows,
      gstNote: doc.gstNote,
      quotedDailyRateNote: doc.quotedDailyRateNote,
      monthlyBillingHeading: doc.monthlyBillingHeading,
      monthlyBillingNote: doc.monthlyBillingNote,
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
    const typeRaw = String(body.quotationType || "MONTHLY").trim().toUpperCase();
    const quotationType: QuotationType = (QUOTATION_TYPES as readonly string[]).includes(typeRaw)
      ? (typeRaw as QuotationType)
      : "MONTHLY";

    const toNameInput = String(body.toName || "").trim();
    const metaFields = Array.isArray(body.metaFields)
      ? sanitizeQuotationMetaFields(body.metaFields)
      : undefined;
    const metaToVal = metaFields
      ?.find((f) => f.enabled && /^(to|client|recipient)/i.test(f.label))
      ?.value.trim();
    const toName = toNameInput || metaToVal || "";
    const siteNameInput = String(body.siteName || "").trim();
    const siteFieldEnabled = metaFields
      ? metaFields.some((f) => f.id === "siteName" && f.enabled)
      : true;
    const siteName =
      siteNameInput ||
      (quotationType === "SECURITY_GUARD" ? String(body.workType || "Security Guard").trim() : "");
    const rateItems = sanitizeRateItems(body.rateItems);
    const roleColumns = sanitizeRoleColumns(body.roleColumns);
    const breakdownRows = sanitizeBreakdownRows(body.breakdownRows);

    if (!toName) {
      res.status(400).json({ success: false, message: "Required field: toName" });
      return;
    }
    if (quotationType === "MONTHLY") {
      if (siteFieldEnabled && !siteName && !metaFields) {
        res.status(400).json({ success: false, message: "Required fields: toName and siteName" });
        return;
      }
      if (rateItems.length === 0) {
        res.status(400).json({ success: false, message: "At least one commercial rate row is required." });
        return;
      }
    } else if (breakdownRows.length === 0 && rateItems.length === 0) {
      res.status(400).json({
        success: false,
        message: "At least one cost breakdown row is required.",
      });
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
        : siteName
          ? await AdminSite.findOne({ siteName: new RegExp(`^${escapeRegex(siteName)}$`, "i") }).select("_id").lean()
          : null;

    const statusRaw = String(body.status || "DRAFT").trim().toUpperCase();
    const status: QuotationStatus = (QUOTATION_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as QuotationStatus)
      : "DRAFT";

    const defaultHeadline =
      quotationType === "SECURITY_GUARD"
        ? "SECURITY GUARD | MANPOWER DEPLOYMENT"
        : quotationType === "PER_DAY" && roleColumns.length > 0
          ? roleColumns.map((c) => c.replace(/\s+/g, " ").toUpperCase()).join(" | ")
          : rateItems.map((r) => r.serviceName.toUpperCase()).join("  |  ") || "MANPOWER DEPLOYMENT";

    const created = await AdminQuotation.create({
      quotationType,
      quotationNo,
      quotationDate,
      dateLabel,
      titleLine1: String(body.titleLine1 || "MANPOWER SUPPLY QUOTATION").trim(),
      titleLine2: String(body.titleLine2 || "QUOTATION").trim(),
      servicesHeadline: String(body.servicesHeadline || defaultHeadline).trim(),
      toName,
      siteId: siteObj?._id ?? null,
      siteName,
      address: String(body.address || "").trim(),
      contactPerson: String(body.contactPerson || "").trim(),
      mobile: String(body.mobile || "").trim(),
      email: String(body.email || "").trim().toLowerCase(),
      headerMobile: String(body.headerMobile ?? "9831250270 / 9339988999").trim(),
      headerEmail: String(body.headerEmail ?? "advancedcorporatesecurityj@gmail.com").trim(),
      workType: String(body.workType || rateItems.map((r) => r.serviceName).join(" / ") || "Security Guard").trim(),
      dutyBasis: String(body.dutyBasis || "12 hours/day | 30 days/month").trim(),
      baseDuty: String(body.baseDuty || "").trim(),
      metaFields,
      salutation: String(body.salutation || "Dear Sir / Madam,").trim(),
      introText: String(
        body.introText ||
          `Advance Corporate Security (ACS) is pleased to submit our quotation for manpower deployment${siteName ? ` at your ${siteName} site` : ""}.`
      ).trim(),
      rateItems,
      roleColumns,
      breakdownRows,
      gstNote: String(body.gstNote || "Extra as applicable, as per Government rules.").trim(),
      quotedDailyRateNote: String(body.quotedDailyRateNote || "").trim(),
      monthlyBillingHeading: String(body.monthlyBillingHeading || "MONTHLY BILLING (26 DAYS):").trim(),
      monthlyBillingNote: String(body.monthlyBillingNote || "").trim(),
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
      `Quotation ${created.quotationNo} created for ${created.toName}${created.siteName ? ` (${created.siteName})` : ""}.`,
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
      const qType = String(updates.quotationType || "").trim().toUpperCase();
      if (qType === "MONTHLY" && cleanedRates.length === 0) {
        res.status(400).json({ success: false, message: "At least one valid commercial rate row is required." });
        return;
      }
      updates.rateItems = cleanedRates;
    }
    if (updates.roleColumns !== undefined) {
      updates.roleColumns = sanitizeRoleColumns(updates.roleColumns);
    }
    if (updates.breakdownRows !== undefined) {
      updates.breakdownRows = sanitizeBreakdownRows(updates.breakdownRows);
    }
    if (updates.terms !== undefined) {
      updates.terms = sanitizeTerms(updates.terms);
    }
    if (updates.metaFields !== undefined) {
      updates.metaFields = sanitizeQuotationMetaFields(updates.metaFields);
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
