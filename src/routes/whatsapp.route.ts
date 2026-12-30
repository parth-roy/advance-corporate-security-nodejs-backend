import { Router, Request, Response, NextFunction } from "express";
import { appendWhatsAppMessage } from "../utils/googleSheets";
import { Inquiry } from "../models/Inquiry.model";
import { sendInstantWhatsAppAlert } from "../utils/whatsappNotify";

export const whatsappRouter = Router();

function generateWaLeadId(): string {
  const year = new Date().getFullYear();
  const token = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `ACS-WA-${year}-${token}`;
}

whatsappRouter.post("/", async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      name,
      fullName,
      phone,
      contactNumber,
      intent,
      service,
      deploymentLocation,
      location,
      headcount,
      guardsCount,
      manCount,
      organization,
      premises,
      supportOrg,
      city,
      source,
      leadId: incomingLeadId,
      clientRequestId,
    } = req.body;

    const cleanName = (name || fullName || "WhatsApp Visitor").trim();
    const cleanPhone = (phone || contactNumber || "").trim();
    const cleanIntent = (intent || "SECURITY").trim();
    const cleanService = (service || "General").trim();
    const cleanLocation = (deploymentLocation || location || city || "Pan-India").trim();
    const cleanHeadcount = String(headcount || guardsCount || manCount || "").trim();
    const cleanOrg = (organization || premises || supportOrg || "").trim();
    const cleanCity = (city || cleanLocation || "").trim();
    const leadId = String(incomingLeadId || clientRequestId || "").trim() || generateWaLeadId();

    const parsedDigits = cleanHeadcount.match(/\d+/g);
    const manpowerNum = parsedDigits ? Number(parsedDigits[parsedDigits.length - 1]) : undefined;

    // 1. Persist directly into MongoDB Inquiry collection so live dashboards capture WhatsApp leads
    let savedId: string | null = null;
    try {
      const doc = new Inquiry({
        leadId,
        name: cleanName,
        organization: cleanOrg || undefined,
        email: "whatsapp-lead@advancecorporatesecurity.com",
        phone: cleanPhone || "Not provided",
        service: `${cleanService} (WhatsApp: ${cleanIntent})`,
        city: cleanCity,
        manpowerCount: manpowerNum && Number.isFinite(manpowerNum) && manpowerNum >= 1 ? manpowerNum : undefined,
        headcountRange: cleanHeadcount || undefined,
        message: `WhatsApp Intent Modal submission [${cleanIntent}] from ${source || "website_whatsapp_modal"}. Location: ${cleanLocation}. Headcount: ${cleanHeadcount || "TBD"}.`,
        stage: "lead",
        status: "new",
        assignedOwner: "South & National WhatsApp Desk",
        ownerDesk: "ACS WhatsApp Desk (+91 93314 88999)",
        slaTarget: "Within 15 Minutes",
        followUpDeadline: new Date(Date.now() + 15 * 60 * 1000),
        stageHistory: [
          {
            stage: "lead",
            enteredAt: new Date(),
            changedBy: "WhatsApp Intent Modal",
            notes: `Auto-logged via /api/whatsapp-log (${cleanIntent})`,
          },
        ],
        ipAddress: req.ip || req.socket?.remoteAddress,
      });
      const saved = await doc.save();
      savedId = String(saved._id);
    } catch (dbErr) {
      console.error("[WhatsApp Route] MongoDB save error:", (dbErr as Error).message);
    }

    // Respond quickly with persisted leadId
    res.status(200).json({
      success: true,
      message: "WhatsApp intent saved to MongoDB and queued for notification",
      data: {
        id: savedId,
        leadId,
        savedToDb: Boolean(savedId),
        notifyPhone: "+91 93314 88999",
        name: cleanName,
        phone: cleanPhone,
        intent: cleanIntent,
        service: cleanService,
        deploymentLocation: cleanLocation,
      },
    });

    // 2. Fire-and-forget: instant WhatsApp alert (+91 93314 88999) + Google Sheets log
    Promise.allSettled([
      sendInstantWhatsAppAlert({
        leadId,
        source: source || "WhatsApp Intent Modal",
        name: cleanName,
        phone: cleanPhone || "Not provided",
        organization: cleanOrg || undefined,
        service: `${cleanService} (${cleanIntent})`,
        city: cleanLocation,
        headcount: cleanHeadcount || undefined,
      }),
      appendWhatsAppMessage({
        id: leadId,
        name: cleanName,
        phone: cleanPhone,
        intent: cleanIntent as any,
        service: cleanService,
        deploymentLocation: cleanLocation,
        headcount: cleanHeadcount,
        organization: cleanOrg,
        city: cleanCity,
        source: source || "website_whatsapp_modal",
      }),
    ]).catch((err) => {
      console.error("[WhatsApp Route] Async notify/sheets error:", err);
    });
  } catch (err) {
    next(err);
  }
});
