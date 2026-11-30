import mongoose, { Schema, Document, Model } from "mongoose";

export const QUOTATION_TYPES = ["MONTHLY", "PER_PARTY"] as const;
export type QuotationType = (typeof QUOTATION_TYPES)[number];

export const QUOTATION_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export interface IQuotationRateRow {
  serviceName: string;
  dutyLine1: string;
  dutyLine2: string;
  monthlyRateText: string;
  rateAmount?: number;
  rateUnit?: string;
}

export interface IAdminQuotation extends Document {
  quotationType: QuotationType;
  quotationNo: string;
  quotationDate: string;
  dateLabel: string;
  titleLine1: string;
  titleLine2: string;
  servicesHeadline: string;
  toName: string;
  siteId?: mongoose.Types.ObjectId | null;
  siteName: string;
  address: string;
  mobile: string;
  email: string;
  workType: string;
  dutyBasis: string;
  salutation: string;
  introText: string;
  rateItems: IQuotationRateRow[];
  gstNote: string;
  includedNote: string;
  terms: string[];
  closingText: string;
  signatoryOrg: string;
  signatoryLine: string;
  status: QuotationStatus;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const QuotationRateRowSchema = new Schema<IQuotationRateRow>(
  {
    serviceName: { type: String, required: true, trim: true, maxlength: 160 },
    dutyLine1: { type: String, default: "12 hours/day", trim: true, maxlength: 120 },
    dutyLine2: { type: String, default: "30 days/month", trim: true, maxlength: 120 },
    monthlyRateText: { type: String, required: true, trim: true, maxlength: 160 },
    rateAmount: { type: Number, default: 0, min: 0 },
    rateUnit: { type: String, default: "per person/month", trim: true, maxlength: 80 },
  },
  { _id: false }
);

const AdminQuotationSchema = new Schema<IAdminQuotation>(
  {
    quotationType: {
      type: String,
      enum: QUOTATION_TYPES,
      default: "MONTHLY",
      index: true,
    },
    quotationNo: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: 80,
      index: true,
    },
    quotationDate: { type: String, default: "", trim: true, maxlength: 20 },
    dateLabel: { type: String, required: true, trim: true, maxlength: 60 },
    titleLine1: { type: String, default: "MANPOWER SUPPLY QUOTATION", trim: true, maxlength: 120 },
    titleLine2: { type: String, default: "QUOTATION", trim: true, maxlength: 80 },
    servicesHeadline: {
      type: String,
      default: "SECURITY GUARD  |  SECURITY SUPERVISOR",
      trim: true,
      maxlength: 240,
    },
    toName: { type: String, required: true, trim: true, maxlength: 200 },
    siteId: {
      type: Schema.Types.ObjectId,
      ref: "AdminSite",
      default: null,
      index: true,
    },
    siteName: { type: String, required: true, trim: true, maxlength: 200, index: true },
    address: { type: String, default: "", trim: true, maxlength: 500 },
    mobile: { type: String, default: "", trim: true, maxlength: 40 },
    email: { type: String, default: "", trim: true, lowercase: true, maxlength: 160 },
    workType: { type: String, default: "Security Guard / Security Supervisor", trim: true, maxlength: 240 },
    dutyBasis: { type: String, default: "12 hours/day | 30 days/month", trim: true, maxlength: 160 },
    salutation: { type: String, default: "Dear Sir / Madam,", trim: true, maxlength: 160 },
    introText: { type: String, default: "", trim: true, maxlength: 1000 },
    rateItems: { type: [QuotationRateRowSchema], default: [] },
    gstNote: {
      type: String,
      default: "Extra as applicable, as per Government rules.",
      trim: true,
      maxlength: 300,
    },
    includedNote: {
      type: String,
      default: "Security compliance and service support as applicable.",
      trim: true,
      maxlength: 300,
    },
    terms: { type: [String], default: [] },
    closingText: { type: String, default: "We look forward to your confirmation.", trim: true, maxlength: 300 },
    signatoryOrg: { type: String, default: "For ADVANCE CORPORATE SECURITY", trim: true, maxlength: 160 },
    signatoryLine: {
      type: String,
      default: "Jai Gopal Roy | Proprietor / Authorized Signatory",
      trim: true,
      maxlength: 200,
    },
    status: {
      type: String,
      enum: QUOTATION_STATUSES,
      default: "DRAFT",
      index: true,
    },
    notes: { type: String, default: "", trim: true, maxlength: 1000 },
  },
  { timestamps: true, collection: "admin_quotations" }
);

AdminQuotationSchema.index({ quotationType: 1, createdAt: -1 });
AdminQuotationSchema.index({ siteName: 1, status: 1 });

export const AdminQuotation: Model<IAdminQuotation> =
  mongoose.models.AdminQuotation ||
  mongoose.model<IAdminQuotation>("AdminQuotation", AdminQuotationSchema);
