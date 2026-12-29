import { Router, Request, Response } from "express";
import { getContactPolicy } from "../utils/contactPolicy";

export const contactConfigRouter = Router();

/**
 * GET /api/config/contact?state=...&city=...
 * Returns the canonical call & WhatsApp contact policy based on strict
 * West Bengal vs. Rest-of-India rules.
 *
 * Also reads Cloudflare edge headers (cf-region / cf-ipcity) when no explicit
 * query params are provided.
 */
contactConfigRouter.get("/contact", (req: Request, res: Response) => {
  const qState = typeof req.query.state === "string" ? req.query.state : undefined;
  const qCity = typeof req.query.city === "string" ? req.query.city : undefined;

  const cfRegion =
    typeof req.headers["cf-region"] === "string" ? req.headers["cf-region"] : undefined;
  const cfCity =
    typeof req.headers["cf-ipcity"] === "string" ? req.headers["cf-ipcity"] : undefined;

  const resolvedState = qState || (!qCity ? cfRegion : undefined);
  const resolvedCity = qCity || (!qState ? cfCity : undefined);

  const policy = getContactPolicy(resolvedState, resolvedCity);

  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.json({
    success: true,
    data: {
      isWestBengal: policy.isWestBengal,
      primaryPhone: policy.primaryPhone,
      primaryTel: policy.primaryTel,
      phones: policy.phones,
      phoneDisplay: policy.phoneDisplay,
      whatsappPhone: policy.whatsappPhone,
      whatsappDigits: policy.whatsappDigits,
      ownerDesk: policy.ownerDesk,
      resolvedFrom: qState || qCity ? "query" : cfRegion || cfCity ? "cloudflare" : "default",
    },
  });
});
