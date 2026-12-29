// src/utils/whatsappNotify.ts
// Sends an instant B2B lead / WhatsApp intent alert to +91 93314 88999
// Supports either Meta WhatsApp Cloud API (WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID)
// OR a generic WhatsApp webhook (WHATSAPP_ALERT_WEBHOOK_URL).
// Always fails gracefully without blocking lead persistence.

export interface WhatsAppAlertPayload {
  leadId: string;
  source: string;
  name: string;
  phone: string;
  organization?: string;
  service: string;
  city?: string;
  headcount?: string;
  message?: string;
}

import { GLOBAL_WHATSAPP_DIGITS } from "./contactPolicy";
const DEFAULT_ALERT_TO = GLOBAL_WHATSAPP_DIGITS;

export async function sendInstantWhatsAppAlert(payload: WhatsAppAlertPayload): Promise<boolean> {
  const targetDigits = (process.env.ALERT_WHATSAPP_TO || DEFAULT_ALERT_TO).replace(/\D/g, "") || DEFAULT_ALERT_TO;
  const textLines = [
    `🚨 *NEW ACS LEAD (${payload.leadId})*`,
    `Source: ${payload.source}`,
    `Name: ${payload.name}`,
    payload.organization ? `Company: ${payload.organization}` : "",
    `Phone: ${payload.phone}`,
    `Service: ${payload.service}`,
    payload.city ? `Location: ${payload.city}` : "",
    payload.headcount ? `Headcount: ${payload.headcount}` : "",
    payload.message ? `Note: ${payload.message.slice(0, 260)}` : "",
  ].filter(Boolean);
  const text = textLines.join("\n");

  // Option 1: Generic WhatsApp Webhook (e.g., Interakt / AiSensy / WATI / n8n / Make)
  const webhookUrl = process.env.WHATSAPP_ALERT_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: targetDigits,
          text,
          lead: payload,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        console.log(`[WhatsAppNotify] ✅ Webhook alert sent to +${targetDigits} for ${payload.leadId}`);
        return true;
      }
      console.warn(`[WhatsAppNotify] Webhook returned HTTP ${res.status} for ${payload.leadId}`);
    } catch (err) {
      console.warn("[WhatsAppNotify] Webhook error:", (err as Error).message);
    }
  }

  // Option 2: Meta WhatsApp Business Cloud API
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (accessToken && phoneNumberId) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: targetDigits,
          type: "text",
          text: { body: text },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        console.log(`[WhatsAppNotify] ✅ Cloud API alert sent to +${targetDigits} for ${payload.leadId}`);
        return true;
      }
      console.warn(`[WhatsAppNotify] Cloud API returned HTTP ${res.status} for ${payload.leadId}`);
    } catch (err) {
      console.warn("[WhatsAppNotify] Cloud API error:", (err as Error).message);
    }
  }

  console.log(`[WhatsAppNotify] ℹ️ Queued alert metadata for +${targetDigits} (${payload.leadId}) — set WHATSAPP_ALERT_WEBHOOK_URL or WHATSAPP_ACCESS_TOKEN+WHATSAPP_PHONE_NUMBER_ID in .env for server-side push.`);
  return false;
}
