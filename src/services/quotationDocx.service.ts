import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import { IQuotationRateRow } from "../models/admin/AdminQuotation.model";

export interface QuotationDocxInput {
  quotationNo: string;
  dateLabel: string;
  titleLine1: string;
  titleLine2: string;
  servicesHeadline: string;
  toName: string;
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
}

let cachedTemplateParts: {
  templateBuffer: Buffer;
  prefixUpToRedLine1: string;
  redLine2: string;
  sectPrAndClose: string;
} | null = null;

function resolveTemplatePath(): string {
  const candidates = [
    path.resolve(__dirname, "../../templates/monthly-quotation-base.docx"),
    path.resolve(process.cwd(), "templates/monthly-quotation-base.docx"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Monthly quotation Word template not found. Checked: ${candidates.join(", ")}`
  );
}

function getTemplateParts() {
  if (cachedTemplateParts) return cachedTemplateParts;

  const templateBuffer = fs.readFileSync(resolveTemplatePath());
  const zip = new PizZip(templateBuffer);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) {
    throw new Error("Invalid Word template: missing word/document.xml");
  }

  // Keep the exact original <w:document> opening, Header Logo Table, and first crimson divider line
  const firstDividerEndMarker = '<w:pBdr><w:bottom w:val="single" w:sz="18" w:space="1" w:color="C83B50"/></w:pBdr></w:pPr></w:p>';
  const firstDivIdx = docXml.indexOf(firstDividerEndMarker);
  if (firstDivIdx === -1) {
    throw new Error("Unexpected Word template structure (missing header divider)");
  }
  const prefixUpToRedLine1 = docXml.slice(0, firstDivIdx + firstDividerEndMarker.length);

  // Extract the exact second crimson divider line under the title banner
  const secondDividerStart = '<w:p><w:pPr><w:spacing w:before="0" w:after="120" w:line="20" w:lineRule="exact"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="C83B50"/></w:pBdr></w:pPr></w:p>';
  if (!docXml.includes(secondDividerStart)) {
    throw new Error("Unexpected Word template structure (missing banner divider)");
  }

  // Keep exact trailing <w:sectPr ...>...</w:sectPr></w:body></w:document> (preserves margins & footer1.xml rId10)
  const sectIdx = docXml.indexOf("<w:sectPr");
  if (sectIdx === -1) {
    throw new Error("Unexpected Word template structure (missing sectPr)");
  }
  const sectPrAndClose = docXml.slice(sectIdx);

  cachedTemplateParts = {
    templateBuffer,
    prefixUpToRedLine1,
    redLine2: secondDividerStart,
    sectPrAndClose,
  };
  return cachedTemplateParts;
}

function escXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildInfoCellXml(label: string, value: string, fillHex: string, widthDxa: number, gridSpan = 1): string {
  const spanXml = gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : "";
  return (
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widthDxa}"/>${spanXml}` +
    `<w:tcMar><w:top w:w="65" w:type="dxa"/><w:start w:w="75" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:end w:w="75" w:type="dxa"/></w:tcMar>` +
    `<w:vAlign w:val="center"/><w:shd w:fill="${fillHex}" w:val="clear"/>` +
    `<w:tcBorders><w:top w:val="single" w:sz="5" w:color="D4DEE8"/><w:start w:val="single" w:sz="5" w:color="D4DEE8"/><w:bottom w:val="single" w:sz="5" w:color="D4DEE8"/><w:end w:val="single" w:sz="5" w:color="D4DEE8"/></w:tcBorders></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="1C4475"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(label)}  </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="293B50"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(value || "—")}</w:t></w:r>` +
    `</w:p></w:tc>`
  );
}

function buildRateHeaderCellXml(text: string, widthDxa: number): string {
  return (
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widthDxa}"/>` +
    `<w:tcMar><w:top w:w="70" w:type="dxa"/><w:start w:w="80" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:end w:w="80" w:type="dxa"/></w:tcMar>` +
    `<w:shd w:fill="1C4475" w:val="clear"/>` +
    `<w:tcBorders><w:top w:val="single" w:sz="6" w:color="1C4475"/><w:start w:val="single" w:sz="6" w:color="FFFFFF"/><w:bottom w:val="single" w:sz="6" w:color="1C4475"/><w:end w:val="single" w:sz="6" w:color="FFFFFF"/></w:tcBorders>` +
    `<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(text)}</w:t></w:r>` +
    `</w:p></w:tc>`
  );
}

function buildRateBodyRowXml(row: IQuotationRateRow): string {
  const dutyRuns = row.dutyLine2?.trim()
    ? `<w:t>${escXml(row.dutyLine1 || "")}</w:t><w:br/><w:t>${escXml(row.dutyLine2.trim())}</w:t>`
    : `<w:t>${escXml(row.dutyLine1 || "12 hours/day | 30 days/month")}</w:t>`;

  const cellBorders =
    `<w:tcBorders><w:top w:val="single" w:sz="6" w:color="D4DEE8"/><w:start w:val="single" w:sz="6" w:color="D4DEE8"/><w:bottom w:val="single" w:sz="6" w:color="D4DEE8"/><w:end w:val="single" w:sz="6" w:color="D4DEE8"/></w:tcBorders>`;
  const cellMar =
    `<w:tcMar><w:top w:w="85" w:type="dxa"/><w:start w:w="80" w:type="dxa"/><w:bottom w:w="85" w:type="dxa"/><w:end w:w="80" w:type="dxa"/></w:tcMar>`;

  return (
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="3384"/>${cellMar}${cellBorders}<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b w:val="0"/><w:color w:val="293B50"/><w:sz w:val="21"/></w:rPr><w:t>${escXml(row.serviceName)}</w:t></w:r></w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="3096"/>${cellMar}${cellBorders}<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b w:val="0"/><w:color w:val="293B50"/><w:sz w:val="19"/></w:rPr>${dutyRuns}</w:r></w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="3758"/>${cellMar}${cellBorders}<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="293B50"/><w:sz w:val="19"/></w:rPr><w:t>${escXml(row.monthlyRateText)}</w:t></w:r></w:p></w:tc>` +
    `</w:tr>`
  );
}

/**
 * Generates an exact-replica Word (.docx) file by cloning the ACS master quotation
 * Word template (header logo, A4 margins, styling, footer, borders) and injecting
 * dynamic client, rate table, and terms fields.
 */
export function buildMonthlyQuotationDocxBuffer(input: QuotationDocxInput): Buffer {
  const { templateBuffer, prefixUpToRedLine1, redLine2, sectPrAndClose } = getTemplateParts();
  const zip = new PizZip(templateBuffer);

  const rates = input.rateItems.length
    ? input.rateItems
    : [
        {
          serviceName: "Security Guard",
          dutyLine1: "12 hours/day",
          dutyLine2: "30 days/month",
          monthlyRateText: "₹14,200 per person/month",
        },
      ];

  const termsList = (input.terms && input.terms.length > 0
    ? input.terms
    : [
        "Billing will be based on actual deployed manpower and certified attendance.",
        "The quoted monthly rates cover the specified duty basis per month.",
        "Payment is due within 30 days against invoice and attendance confirmation.",
      ]
  ).filter((t) => String(t).trim().length > 0);

  const extraRowsPenalty =
    Math.max(0, rates.length - 2) * 380 + Math.max(0, termsList.length - 3) * 260;
  const spacerAfter = Math.max(360, 2660 - extraRowsPenalty);

  const titleBannerXml =
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="32"/></w:rPr><w:t>${escXml(input.titleLine1 || "MANPOWER SUPPLY QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="30"/></w:rPr><w:t>${escXml(input.titleLine2 || "QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="60" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="C83B50"/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${escXml(input.servicesHeadline || "SECURITY GUARD  |  SECURITY SUPERVISOR")}</w:t></w:r></w:p>`;

  const clientInfoTableXml =
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="5119"/><w:gridCol w:w="5119"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${buildInfoCellXml("QUOTATION NO.", input.quotationNo, "EAF1F7", 5112)}${buildInfoCellXml("DATE", input.dateLabel, "EAF1F7", 5126)}</w:tr>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${buildInfoCellXml("TO", input.toName, "F4F7FA", 5112)}${buildInfoCellXml("SITE", input.siteName, "F4F7FA", 5126)}</w:tr>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${buildInfoCellXml("ADDRESS", input.address, "EAF1F7", 10238, 2)}</w:tr>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${buildInfoCellXml("MOBILE", input.mobile, "F4F7FA", 5112)}${buildInfoCellXml("EMAIL", input.email, "F4F7FA", 5126)}</w:tr>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${buildInfoCellXml("WORK TYPE", input.workType, "EAF1F7", 5112)}${buildInfoCellXml("DUTY BASIS", input.dutyBasis, "EAF1F7", 5126)}</w:tr>` +
    `</w:tbl>`;

  const introSectionXml =
    `<w:p><w:pPr><w:spacing w:before="140" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="23"/></w:rPr><w:t>${escXml(input.salutation)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="100" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="293B50"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(input.introText)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="100" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="214F7F"/><w:sz w:val="24"/></w:rPr><w:t>COMMERCIAL RATE</w:t></w:r></w:p>`;

  const rateTableXml =
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="3413"/><w:gridCol w:w="3413"/><w:gridCol w:w="3413"/></w:tblGrid>` +
    `<w:tr>${buildRateHeaderCellXml("Service / Particulars", 3384)}${buildRateHeaderCellXml("Duty Basis", 3096)}${buildRateHeaderCellXml("Monthly Rate", 3758)}</w:tr>` +
    rates.map(buildRateBodyRowXml).join("") +
    `</w:tbl>`;

  const notesAndTermsXml =
    `<w:p><w:pPr><w:spacing w:before="80" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="1C4475"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">GST: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="293B50"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(input.gstNote)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="80" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:color w:val="1C4475"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">Included in the rate: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="293B50"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(input.includedNote)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="214F7F"/><w:sz w:val="22"/></w:rPr><w:t>BASIC TERMS</w:t></w:r></w:p>` +
    termsList
      .map((term) => {
        const cleanTerm = term.trim().startsWith("•") ? term.trim() : `• ${term.trim()}`;
        return (
          `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="14" w:firstLine="0"/></w:pPr>` +
          `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:color w:val="293B50"/><w:sz w:val="19"/></w:rPr><w:t>${escXml(cleanTerm)}</w:t></w:r></w:p>`
        );
      })
      .join("") +
    `<w:p><w:pPr><w:spacing w:before="20" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="293B50"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(input.closingText || "We look forward to your confirmation.")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="${spacerAfter}" w:line="240" w:lineRule="auto"/></w:pPr></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="24"/></w:rPr><w:t>${escXml(input.signatoryOrg || "For ADVANCE CORPORATE SECURITY")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="293B50"/><w:sz w:val="22"/></w:rPr><w:t>${escXml(input.signatoryLine || "Jai Gopal Roy | Proprietor / Authorized Signatory")}</w:t></w:r></w:p>`;

  const nextDocumentXml =
    prefixUpToRedLine1 +
    titleBannerXml +
    redLine2 +
    clientInfoTableXml +
    introSectionXml +
    rateTableXml +
    notesAndTermsXml +
    sectPrAndClose;

  zip.file("word/document.xml", nextDocumentXml);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}
