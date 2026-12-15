import mongoose, { Schema, Document, Model } from "mongoose";

export const QUOTATION_TYPES = ["MONTHLY", "PER_DAY", "SECURITY_GUARD", "PER_PARTY"] as const;
export type QuotationType = (typeof QUOTATION_TYPES)[number];

export const QUOTATION_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const BREAKDOWN_ROW_STYLES = ["NORMAL", "SUBTOTAL", "HIGHLIGHT", "GRAND_TOTAL"] as const;
export type BreakdownRowStyle = (typeof BREAKDOWN_ROW_STYLES)[number];

export interface IQuotationRateRow {
  serviceName: string;
  dutyLine1: string;
  dutyLine2: string;
  monthlyRateText: string;
  rateAmount?: number;
  rateUnit?: string;
}

export interface IQuotationBreakdownRow {
  particulars: string;
  rateOrSlab?: string;
  amountText?: string;
  values?: string[];
  rowStyle?: BreakdownRowStyle;
}

export interface IQuotationMetaField {
  id: string;
  label: string;
  value: string;
  enabled: boolean;
  fullWidth?: boolean;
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
  contactPerson: string;
  mobile: string;
  email: string;
  headerMobile?: string;
  headerEmail?: string;
  workType: string;
  dutyBasis: string;
  baseDuty: string;
  salutation: string;
  introText: string;
  rateItems: IQuotationRateRow[];
  metaFields?: IQuotationMetaField[];
  roleColumns: string[];
  breakdownRows: IQuotationBreakdownRow[];
  gstNote: string;
  quotedDailyRateNote: string;
  monthlyBillingHeading: string;
  monthlyBillingNote: string;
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

const QuotationBreakdownRowSchema = new Schema<IQuotationBreakdownRow>(
  {
    particulars: { type: String, required: true, trim: true, maxlength: 200 },
    rateOrSlab: { type: String, default: "", trim: true, maxlength: 140 },
    amountText: { type: String, default: "", trim: true, maxlength: 80 },
    values: { type: [String], default: [] },
    rowStyle: {
      type: String,
      enum: BREAKDOWN_ROW_STYLES,
      default: "NORMAL",
    },
  },
  { _id: false }
);

const QuotationMetaFieldSchema = new Schema<IQuotationMetaField>(
  {
    id: { type: String, required: true, trim: true, maxlength: 80 },
    label: { type: String, default: "", trim: true, maxlength: 120 },
    value: { type: String, default: "", trim: true, maxlength: 500 },
    enabled: { type: Boolean, default: true },
    fullWidth: { type: Boolean, default: false },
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
    siteName: { type: String, default: "", trim: true, maxlength: 200, index: true },
    address: { type: String, default: "", trim: true, maxlength: 500 },
    contactPerson: { type: String, default: "", trim: true, maxlength: 160 },
    mobile: { type: String, default: "", trim: true, maxlength: 40 },
    email: { type: String, default: "", trim: true, lowercase: true, maxlength: 160 },
    headerMobile: { type: String, default: "9831250270 / 9339988999", trim: true, maxlength: 120 },
    headerEmail: { type: String, default: "advancedcorporatesecurityj@gmail.com", trim: true, maxlength: 160 },
    workType: { type: String, default: "Security Guard / Security Supervisor", trim: true, maxlength: 240 },
    dutyBasis: { type: String, default: "12 hours/day | 30 days/month", trim: true, maxlength: 160 },
    baseDuty: { type: String, default: "", trim: true, maxlength: 160 },
    salutation: { type: String, default: "Dear Sir / Madam,", trim: true, maxlength: 160 },
    introText: { type: String, default: "", trim: true, maxlength: 1000 },
    rateItems: { type: [QuotationRateRowSchema], default: [] },
    metaFields: { type: [QuotationMetaFieldSchema], default: undefined },
    roleColumns: { type: [String], default: [] },
    breakdownRows: { type: [QuotationBreakdownRowSchema], default: [] },
    gstNote: {
      type: String,
      default: "Extra as applicable, as per Government rules.",
      trim: true,
      maxlength: 300,
    },
    quotedDailyRateNote: { type: String, default: "", trim: true, maxlength: 500 },
    monthlyBillingHeading: { type: String, default: "MONTHLY BILLING (26 DAYS):", trim: true, maxlength: 160 },
    monthlyBillingNote: { type: String, default: "", trim: true, maxlength: 500 },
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
