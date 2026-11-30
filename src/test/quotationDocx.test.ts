import { describe, it } from "node:test";
import assert from "node:assert/strict";
import PizZip from "pizzip";
import { buildMonthlyQuotationDocxBuffer } from "../services/quotationDocx.service";

describe("Monthly Quotation .docx Exact Replica Generator", () => {
  it("generates a valid .docx archive with dynamic client info, multiple rate rows, XML escaping, and preserved logo/footer", () => {
    const buffer = buildMonthlyQuotationDocxBuffer({
      quotationNo: "ACS/QTN/WB/2026-1130-01",
      dateLabel: "30 November 2026",
      titleLine1: "MANPOWER SUPPLY QUOTATION",
      titleLine2: "QUOTATION",
      servicesHeadline: "SECURITY GUARD  |  SECURITY SUPERVISOR  |  HOUSEKEEPING",
      toName: "The Secretary - A & B Association",
      siteName: "Green Park Complex <Phase 1>",
      address: "14, Ho Chi Minh Sarani, Behala, Kolkata - 700034",
      mobile: "9831000011",
      email: "contact@greenpark.in",
      workType: "Security Guard / Supervisor",
      dutyBasis: "12 hours/day | 30 days/month",
      salutation: "Dear Mr. Munshi,",
      introText: "Advance Corporate Security (ACS) is pleased to submit our quotation.",
      rateItems: [
        {
          serviceName: "Security Guard",
          dutyLine1: "12 hours/day",
          dutyLine2: "30 days/month",
          monthlyRateText: "₹14,200 per person/month",
        },
        {
          serviceName: "Security Supervisor",
          dutyLine1: "12 hours/day",
          dutyLine2: "30 days/month",
          monthlyRateText: "₹15,500 per person/month",
        },
        {
          serviceName: "Housekeeping Staff",
          dutyLine1: "8 hours/day",
          dutyLine2: "26 days/month",
          monthlyRateText: "₹12,500 per person/month",
        },
      ],
      gstNote: "Extra as applicable, as per Government rules.",
      includedNote: "Security compliance and service support as applicable.",
      terms: [
        "Billing will be based on actual deployed manpower & certified attendance.",
        "Payment is due within 30 days against invoice.",
      ],
      closingText: "We look forward to your confirmation.",
      signatoryOrg: "For ADVANCE CORPORATE SECURITY",
      signatoryLine: "Jai Gopal Roy | Proprietor / Authorized Signatory",
    });

    assert.ok(Buffer.isBuffer(buffer) && buffer.length > 50000, "Valid .docx binary size");
    const zip = new PizZip(buffer);
    const docXml = zip.file("word/document.xml")?.asText() || "";
    assert.ok(Boolean(zip.file("word/media/image1.png")), "Embedded ACS logo preserved");
    assert.ok(Boolean(zip.file("word/footer1.xml")), "Barrackpore Head Office footer preserved");
    assert.ok(docXml.includes("ACS/QTN/WB/2026-1130-01"));
    assert.ok(docXml.includes("A &amp; B Association"), "XML ampersand escaped properly");
    assert.ok(docXml.includes("Green Park Complex &lt;Phase 1&gt;"), "XML angle brackets escaped properly");
    assert.ok(docXml.includes("Housekeeping Staff"));
    assert.ok(docXml.includes("₹12,500 per person/month"));
    assert.ok(docXml.endsWith("</w:sectPr></w:body></w:document>"));
  });
});
