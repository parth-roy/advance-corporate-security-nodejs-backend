import mongoose, { Document, Schema } from "mongoose";

export type VerificationStatus =
  | "KYC_VERIFIED"
  | "PAYROLL_ACTIVE"
  | "DOCS_SUBMITTED"
  | "UNVERIFIED";

export type OnboardingStatus = "ACTIVE" | "PENDING" | "INACTIVE";
export type PublicConsentStatus = "PENDING" | "GRANTED" | "WITHDRAWN";
export type AvailabilityStatus = "AVAILABLE" | "BUSY" | "OFFLINE" | "DEPLOYED";
export type SyncOutboxStatus = "PENDING" | "SENT" | "FAILED" | "DEAD_LETTER";

export interface IOriginProvenanceEntry {
  sourceSystem: "ACS" | "MM";
  sourceTable: string;
  sourceId: string;
  importedAt: string;
}

export interface ITalentProfile extends Document {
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
  onboardingStatus: OnboardingStatus;
  publicConsentStatus: PublicConsentStatus;
  availabilityStatus: AvailabilityStatus;
  isPublicVisible: boolean;
  experienceBand?: string | null;
  languages: string[];
  originProvenance: IOriginProvenanceEntry[];
  version: number;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const OriginProvenanceSchema = new Schema<IOriginProvenanceEntry>(
  {
    sourceSystem: { type: String, enum: ["ACS", "MM"], required: true },
    sourceTable: { type: String, required: true },
    sourceId: { type: String, required: true },
    importedAt: { type: String, required: true },
  },
  { _id: false }
);

const TalentProfileSchema = new Schema<ITalentProfile>(
  {
    talentId: { type: String, required: true, unique: true, index: true },
    phoneHash: { type: String, default: null },
    phonePrivate: { type: String, default: null, select: false },
    emailPrivate: { type: String, default: null, select: false },
    displayName: { type: String, required: true, trim: true },
    maskedName: { type: String, required: true, trim: true },
    primaryCategory: { type: String, default: "General Worker", trim: true },
    categories: { type: [String], default: [] },
    city: { type: String, default: "Unspecified", trim: true },
    state: { type: String, default: "Unspecified", trim: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    verificationStatus: {
      type: String,
      enum: ["KYC_VERIFIED", "PAYROLL_ACTIVE", "DOCS_SUBMITTED", "UNVERIFIED"],
      default: "UNVERIFIED",
    },
    onboardingStatus: {
      type: String,
      enum: ["ACTIVE", "PENDING", "INACTIVE"],
      default: "ACTIVE",
    },
    publicConsentStatus: {
      type: String,
      enum: ["PENDING", "GRANTED", "WITHDRAWN"],
      default: "PENDING",
    },
    availabilityStatus: {
      type: String,
      enum: ["AVAILABLE", "BUSY", "OFFLINE", "DEPLOYED"],
      default: "AVAILABLE",
    },
    isPublicVisible: { type: Boolean, default: true },
    experienceBand: { type: String, default: null },
    languages: { type: [String], default: [] },
    originProvenance: { type: [OriginProvenanceSchema], default: [], select: false },
    version: { type: Number, default: 1 },
    deletedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "talent_profiles",
  }
);

TalentProfileSchema.index(
  { phoneHash: 1 },
  {
    unique: true,
    partialFilterExpression: { phoneHash: { $type: "string" } },
  }
);
TalentProfileSchema.index({
  isPublicVisible: 1,
  state: 1,
  city: 1,
  primaryCategory: 1,
  verificationStatus: 1,
});
TalentProfileSchema.index({ updatedAt: -1 });
TalentProfileSchema.index({ deletedAt: 1 });

export interface ITalentSyncOutbox extends Document {
  eventId: string;
  talentId: string;
  eventType: "TALENT_UPSERT" | "TALENT_DELETE";
  payload: Record<string, unknown>;
  target: string;
  status: SyncOutboxStatus;
  attempts: number;
  lastError?: string | null;
  nextAttemptAt: Date;
  sentAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const TalentSyncOutboxSchema = new Schema<ITalentSyncOutbox>(
  {
    eventId: { type: String, required: true, unique: true },
    talentId: { type: String, required: true, index: true },
    eventType: { type: String, enum: ["TALENT_UPSERT", "TALENT_DELETE"], required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    target: { type: String, default: "MM" },
    status: {
      type: String,
      enum: ["PENDING", "SENT", "FAILED", "DEAD_LETTER"],
      default: "PENDING",
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    nextAttemptAt: { type: Date, default: Date.now },
    sentAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: "talent_sync_outbox",
  }
);

TalentSyncOutboxSchema.index({ status: 1, nextAttemptAt: 1 });

export interface ITalentSyncEvent extends Document {
  eventId: string;
  source: "ACS" | "MM";
  talentId: string;
  eventType: "TALENT_UPSERT" | "TALENT_DELETE";
  version: number;
  status: "PROCESSED" | "SKIPPED_STALE" | "FAILED";
  note?: string | null;
  processedAt: Date;
}

const TalentSyncEventSchema = new Schema<ITalentSyncEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    source: { type: String, enum: ["ACS", "MM"], required: true },
    talentId: { type: String, required: true, index: true },
    eventType: { type: String, enum: ["TALENT_UPSERT", "TALENT_DELETE"], required: true },
    version: { type: Number, default: 1 },
    status: {
      type: String,
      enum: ["PROCESSED", "SKIPPED_STALE", "FAILED"],
      default: "PROCESSED",
    },
    note: { type: String, default: null },
    processedAt: { type: Date, default: Date.now },
  },
  {
    collection: "talent_sync_events",
  }
);

TalentSyncEventSchema.index({ processedAt: -1 });

export const TalentProfile =
  mongoose.models.TalentProfile ||
  mongoose.model<ITalentProfile>("TalentProfile", TalentProfileSchema);

export const TalentSyncOutbox =
  mongoose.models.TalentSyncOutbox ||
  mongoose.model<ITalentSyncOutbox>("TalentSyncOutbox", TalentSyncOutboxSchema);

export const TalentSyncEvent =
  mongoose.models.TalentSyncEvent ||
  mongoose.model<ITalentSyncEvent>("TalentSyncEvent", TalentSyncEventSchema);
