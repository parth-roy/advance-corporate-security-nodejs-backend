import { describe, it } from "node:test";
import assert from "node:assert/strict";
import PizZip from "pizzip";
import {
  buildMonthlyQuotationDocxBuffer,
  buildPerDayQuotationDocxBuffer,
  buildSecurityGuardQuotationDocxBuffer,
} from "../services/quotationDocx.service";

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

  it("generates Only For Security Guard (With Bonus) .docx with dynamic cost breakdown rows and XML escaping", () => {
    const buffer = buildSecurityGuardQuotationDocxBuffer({
      quotationNo: "ACS/QTN/WB/2026-1124-BM01",
      dateLabel: "24 November 2026",
      titleLine1: "MANPOWER SUPPLY QUOTATION",
      titleLine2: "QUOTATION",
      servicesHeadline: "SECURITY GUARD | MANPOWER DEPLOYMENT",
      toName: "Mr. Biswajit Mondal & Co.",
      siteName: "",
      address: "",
      mobile: "",
      email: "biswajittapajita@gmail.com",
      workType: "Security Guard",
      dutyBasis: "08 hours/day | 26 days/month",
      salutation: "Dear Mr. Biswajit Mondal,",
      introText: "Advance Corporate Security (ACS) is pleased to submit its quotation.",
      rateItems: [],
      breakdownRows: [
        { particulars: "Minimum Wages w.e.f. 01.10.2026", rateOrSlab: "Monthly wage", amountText: "26,624.00", rowStyle: "NORMAL" },
        { particulars: "Bonus @ 8.33%", rateOrSlab: "Slab: INR 21,000", amountText: "1,749.30", rowStyle: "NORMAL" },
        { particulars: "ROUND OFF", rateOrSlab: "-", amountText: "34,890.00", rowStyle: "GRAND_TOTAL" },
      ],
      gstNote: "Extra as applicable, as per Government rules.",
      includedNote: "Statutory contribution and administration components.",
      terms: ["Billing will be based on actual deployed manpower."],
      closingText: "We look forward to your confirmation.",
      signatoryOrg: "For ADVANCE CORPORATE SECURITY",
      signatoryLine: "Jai Gopal Roy | Proprietor / Authorized Signatory",
    });

    assert.ok(Buffer.isBuffer(buffer) && buffer.length > 50000);
    const zip = new PizZip(buffer);
    const docXml = zip.file("word/document.xml")?.asText() || "";
    assert.ok(Boolean(zip.file("word/header1.xml")), "ACS Header banner XML preserved");
    assert.ok(Boolean(zip.file("word/footer1.xml")), "Footer preserved");
    assert.ok(Boolean(zip.file("word/media/image1.png")), "Embedded header logo preserved");
    assert.ok(docXml.includes("Mr. Biswajit Mondal &amp; Co."));
    assert.ok(docXml.includes("Bonus @ 8.33%"));
    assert.ok(docXml.includes("34,890.00"));
    assert.ok(docXml.endsWith("</w:sectPr></w:body></w:document>"));
  });

  it("generates Per Day Basis .docx supporting dynamic 3 role columns, kind attn, and daily/monthly summary notes", () => {
    const buffer = buildPerDayQuotationDocxBuffer({
      quotationNo: "ACS/QTN/WB/2026-1127-01",
      dateLabel: "27 November 2026",
      titleLine1: "MANPOWER SUPPLY QUOTATION",
      titleLine2: "QUOTATION",
      servicesHeadline: "HOUSEKEEPING | HOUSEKEEPING SUPERVISOR | SECURITY GUARD",
      toName: "Henfruit Proteins PVT. LTD.",
      siteName: "Ambala Plant, Haryana",
      address: "",
      contactPerson: "Joginder Kumar",
      mobile: "8810188720",
      email: "",
      workType: "",
      dutyBasis: "Per day / per head",
      baseDuty: "12 Hrs / 26 Days",
      salutation: "Dear Sir/Madam,",
      introText: "Advance Corporate Security (ACS) is pleased to submit this quotation.",
      rateItems: [],
      roleColumns: ["HOUSEKEEPING", "HOUSEKEEPING\nSUPERVISOR", "SECURITY GUARD"],
      breakdownRows: [
        { particulars: "BASIC CHARGES AS PER GOVT. RULES", values: ["645", "712", "680"], rowStyle: "NORMAL" },
        { particulars: "PER DAY 12 HRS / 26 DAYS", values: ["932", "1029", "980"], rowStyle: "HIGHLIGHT" },
        { particulars: "GRAND TOTAL - 12 HRS / 26 DAYS", values: ["24,232", "26,754", "25,480"], rowStyle: "GRAND_TOTAL" },
      ],
      gstNote: "Extra as applicable, as per Government rules.",
      quotedDailyRateNote: "Housekeeping - Rs. 932 | Supervisor - Rs. 1,029 | Guard - Rs. 980",
      monthlyBillingHeading: "MONTHLY BILLING (26 DAYS):",
      monthlyBillingNote: "Housekeeping - Rs. 24,232 | Supervisor - Rs. 26,754 | Guard - Rs. 25,480",
      includedNote: "Statutory compliance and manpower service support as applicable.",
      terms: ["Payment is due within 30 days."],
      closingText: "We look forward to your confirmation.",
      signatoryOrg: "For ADVANCE CORPORATE SECURITY",
      signatoryLine: "Jai Gopal Roy | Proprietor / Authorized Signatory",
    });

    assert.ok(Buffer.isBuffer(buffer) && buffer.length > 50000);
    const zip = new PizZip(buffer);
    const docXml = zip.file("word/document.xml")?.asText() || "";
    assert.ok(Boolean(zip.file("word/header1.xml")));
    assert.ok(Boolean(zip.file("word/footer1.xml")));
    assert.ok(docXml.includes("Henfruit Proteins PVT. LTD."));
    assert.ok(docXml.includes("Joginder Kumar"));
    assert.ok(docXml.includes("SECURITY GUARD"));
    assert.ok(docXml.includes("25,480"));
    assert.ok(docXml.includes("QUOTED DAILY RATE:"));
    assert.ok(docXml.endsWith("</w:sectPr></w:body></w:document>"));
  });
});
