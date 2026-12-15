import fs from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import {
  BreakdownRowStyle,
  IQuotationBreakdownRow,
  IQuotationMetaField,
  IQuotationRateRow,
} from "../models/admin/AdminQuotation.model";

export const DEFAULT_LETTERHEAD_MOBILE = "9831250270 / 9339988999";
export const DEFAULT_LETTERHEAD_EMAIL = "advancedcorporatesecurityj@gmail.com";

export const UNIVERSAL_HEAD_OFFICE_ADDRESS =
  "Head Office: 29/23/A, Ghosh Para Road, Barrackpore, Kolkata - 700120";
export const UNIVERSAL_HEAD_OFFICE_CONTACT =
  "www.advancecorporatesecurity.com | advancecorporatesecurityj@gmail.com";

export interface QuotationDocxInput {
  quotationNo: string;
  dateLabel: string;
  titleLine1: string;
  titleLine2: string;
  servicesHeadline: string;
  toName: string;
  siteName: string;
  address: string;
  contactPerson?: string;
  mobile: string;
  email: string;
  headerMobile?: string;
  headerEmail?: string;
  workType: string;
  dutyBasis: string;
  baseDuty?: string;
  metaFields?: IQuotationMetaField[];
  salutation: string;
  introText: string;
  rateItems: IQuotationRateRow[];
  roleColumns?: string[];
  breakdownRows?: IQuotationBreakdownRow[];
  gstNote: string;
  quotedDailyRateNote?: string;
  monthlyBillingHeading?: string;
  monthlyBillingNote?: string;
  includedNote: string;
  terms: string[];
  closingText: string;
  signatoryOrg: string;
  signatoryLine: string;
}

let cachedTemplateParts: {
  templateBuffer: Buffer;
  prefixUpToBody: string;
  redLine2: string;
  sectPrAndClose: string;
} | null = null;

function resolveTemplatePath(filename = "monthly-quotation-base.docx"): string {
  const candidates = [
    path.resolve(__dirname, `../../templates/${filename}`),
    path.resolve(process.cwd(), `templates/${filename}`),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Quotation Word template "${filename}" not found. Checked: ${candidates.join(", ")}`
  );
}

let cachedLetterheadMedia: {
  logo: Buffer;
  iaf: Buffer;
  egac: Buffer;
  ohsas: Buffer;
} | null = null;

function getLetterheadMedia() {
  if (cachedLetterheadMedia) return cachedLetterheadMedia;
  cachedLetterheadMedia = {
    logo: fs.readFileSync(resolveTemplatePath("letterhead/acs-lh-logo.png")),
    iaf: fs.readFileSync(resolveTemplatePath("letterhead/acs-lh-iaf.jpeg")),
    egac: fs.readFileSync(resolveTemplatePath("letterhead/acs-lh-egac.png")),
    ohsas: fs.readFileSync(resolveTemplatePath("letterhead/acs-lh-ohsas.jpeg")),
  };
  return cachedLetterheadMedia;
}

function getTemplateParts() {
  if (cachedTemplateParts) return cachedTemplateParts;

  const templateBuffer = fs.readFileSync(resolveTemplatePath());
  const zip = new PizZip(templateBuffer);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) {
    throw new Error("Invalid Word template: missing word/document.xml");
  }

  const bodyStartIdx = docXml.indexOf("<w:body>");
  if (bodyStartIdx === -1) {
    throw new Error("Unexpected Word template structure (missing <w:body>)");
  }
  const prefixUpToBody = docXml.slice(0, bodyStartIdx + "<w:body>".length);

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
    prefixUpToBody,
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

const UNIVERSAL_FOOTER_XML =
  `<?xml version='1.0' encoding='UTF-8' standalone='yes'?>` +
  `<w:ftr xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mo="http://schemas.microsoft.com/office/mac/office/2008/main" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" mc:Ignorable="w14 wp14">` +
  `<w:p><w:pPr><w:pStyle w:val="Footer"/><w:spacing w:before="80" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>` +
  `<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="D4DEE8"/></w:pBdr></w:pPr>` +
  `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="5C6F82"/><w:sz w:val="16"/></w:rPr><w:t>${escXml(UNIVERSAL_HEAD_OFFICE_ADDRESS)}</w:t></w:r></w:p>` +
  `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
  `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="5C6F82"/><w:sz w:val="16"/></w:rPr><w:t>${escXml(UNIVERSAL_HEAD_OFFICE_CONTACT)}</w:t></w:r></w:p>` +
  `</w:ftr>`;

function buildInlineImageRunXml(
  rId: string,
  docPrId: number,
  name: string,
  cx: number,
  cy: number
): string {
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docPrId}" name="${escXml(name)}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escXml(name)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  );
}

function buildOfficialLetterheadXml(
  rIds: { logo: string; iaf: string; egac: string; ohsas: string },
  headerMobileRaw?: string,
  headerEmailRaw?: string
): string {
  const headerMobile = String(headerMobileRaw ?? DEFAULT_LETTERHEAD_MOBILE).trim() || DEFAULT_LETTERHEAD_MOBILE;
  const headerEmail = String(headerEmailRaw ?? DEFAULT_LETTERHEAD_EMAIL).trim() || DEFAULT_LETTERHEAD_EMAIL;

  const noBorders =
    `<w:tcBorders><w:top w:val="none" w:sz="0" w:color="auto"/><w:start w:val="none" w:sz="0" w:color="auto"/>` +
    `<w:bottom w:val="none" w:sz="0" w:color="auto"/><w:end w:val="none" w:sz="0" w:color="auto"/></w:tcBorders>`;
  const isoBoxBorders =
    `<w:pBdr><w:top w:val="single" w:sz="4" w:space="2" w:color="C5CCD6"/><w:left w:val="single" w:sz="4" w:space="4" w:color="C5CCD6"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="2" w:color="C5CCD6"/><w:right w:val="single" w:sz="4" w:space="4" w:color="C5CCD6"/></w:pBdr>`;
  const tightMar = `<w:tcMar><w:top w:w="5" w:type="dxa"/><w:start w:w="15" w:type="dxa"/><w:bottom w:w="5" w:type="dxa"/><w:end w:w="15" w:type="dxa"/></w:tcMar>`;

  const addrLine = (text: string) =>
    `<w:p><w:pPr><w:spacing w:before="0" w:after="6" w:line="225" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="000000"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;

  const titleXml =
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial Black" w:hAnsi="Arial Black"/><w:b/><w:i w:val="0"/><w:color w:val="FF0000"/><w:sz w:val="50"/><w:u w:val="single"/></w:rPr><w:t>ADVANCE CORPORATE SECURITY</w:t></w:r></w:p>`;

  const tableXml =
    `<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="10238"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblBorders><w:top w:val="none" w:sz="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:color="auto"/><w:insideH w:val="none" w:sz="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:color="auto"/></w:tblBorders></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="2450"/><w:gridCol w:w="4988"/><w:gridCol w:w="2800"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="2450"/><w:vMerge w:val="restart"/>${noBorders}${tightMar}<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="30" w:line="220" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    buildInlineImageRunXml(rIds.logo, 101, "acs-lh-logo.png", 1600200, 631658) +
    `</w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="auto"/><w:jc w:val="center"/>${isoBoxBorders}</w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="525E6E"/><w:sz w:val="16"/></w:rPr><w:t>ISO 9001: 2015 Certified</w:t></w:r></w:p>` +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="7788"/><w:gridSpan w:val="2"/>${noBorders}${tightMar}<w:vAlign w:val="top"/></w:tcPr>` +
    addrLine("Head Office: 29/23/A, Ghosh Para Road, Barrackpore, Kolkata- 700120.") +
    addrLine("Branch Office: Port Blair lane, 1st Floor Port Plaza Building, Shanti Bazar") +
    `</w:tc>` +
    `</w:tr>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="2450"/><w:vMerge/>${noBorders}${tightMar}</w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="180" w:lineRule="auto"/></w:pPr></w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4988"/>${noBorders}${tightMar}<w:vAlign w:val="bottom"/></w:tcPr>` +
    addrLine("Barrackpore, Kolkata-700120.") +
    addrLine(`Tel: 033-2545-0270, Mob No.: ${headerMobile}`) +
    addrLine(`E-mail: ${headerEmail}`) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="2800"/>${noBorders}${tightMar}<w:vAlign w:val="bottom"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr>` +
    buildInlineImageRunXml(rIds.iaf, 102, "acs-lh-iaf.jpeg", 720000, 476054) +
    `<w:r><w:t xml:space="preserve"> </w:t></w:r>` +
    buildInlineImageRunXml(rIds.egac, 103, "acs-lh-egac.png", 470000, 478174) +
    `<w:r><w:t xml:space="preserve"> </w:t></w:r>` +
    buildInlineImageRunXml(rIds.ohsas, 104, "acs-lh-ohsas.jpeg", 520000, 500451) +
    `</w:p></w:tc>` +
    `</w:tr>` +
    `</w:tbl>`;

  const serviceStripXml =
    `<w:p><w:pPr><w:spacing w:before="30" w:after="90" w:line="220" w:lineRule="auto"/><w:jc w:val="center"/>` +
    `<w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="000000"/><w:bottom w:val="single" w:sz="6" w:space="2" w:color="000000"/></w:pBdr></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:i w:val="0"/><w:color w:val="000000"/><w:sz w:val="15"/></w:rPr>` +
    `<w:t>SECURITY SERVICES, MAN POWER &amp; CONSERVANCY SERVICES IN GOVT, SEMI-GOVT, INDUSTRIAL AND COMMERCIAL SECTOR</w:t></w:r></w:p>`;

  return titleXml + tableXml + serviceStripXml;
}

function attachLetterheadMediaToZip(
  zip: PizZip,
  relsPath: "word/_rels/document.xml.rels" | "word/_rels/header1.xml.rels",
  replaceAllRels = false
): { logo: string; iaf: string; egac: string; ohsas: string } {
  const media = getLetterheadMedia();
  zip.file("word/media/lh-logo.png", media.logo);
  zip.file("word/media/lh-iaf.jpeg", media.iaf);
  zip.file("word/media/lh-egac.png", media.egac);
  zip.file("word/media/lh-ohsas.jpeg", media.ohsas);

  const relEntries = [
    { id: "rIdLh1", target: "media/lh-logo.png" },
    { id: "rIdLh2", target: "media/lh-iaf.jpeg" },
    { id: "rIdLh3", target: "media/lh-egac.png" },
    { id: "rIdLh4", target: "media/lh-ohsas.jpeg" },
  ];
  const relXml = relEntries
    .map(
      (r) =>
        `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${r.target}"/>`
    )
    .join("");

  if (replaceAllRels || !zip.file(relsPath)) {
    zip.file(
      relsPath,
      `<?xml version='1.0' encoding='UTF-8' standalone='yes'?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relXml}</Relationships>`
    );
  } else {
    const existing = zip.file(relsPath)!.asText();
    zip.file(relsPath, existing.replace("</Relationships>", `${relXml}</Relationships>`));
  }

  return { logo: "rIdLh1", iaf: "rIdLh2", egac: "rIdLh3", ohsas: "rIdLh4" };
}

function applyOfficialHeader1AndFooter(
  zip: PizZip,
  sectPrAndClose: string,
  input: QuotationDocxInput
): string {
  const rIds = attachLetterheadMediaToZip(zip, "word/_rels/header1.xml.rels", true);
  const headerXml =
    `<?xml version='1.0' encoding='UTF-8' standalone='yes'?>` +
    `<w:hdr xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:mo="http://schemas.microsoft.com/office/mac/office/2008/main" xmlns:mv="urn:schemas-microsoft-com:mac:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" mc:Ignorable="w14 wp14">` +
    buildOfficialLetterheadXml(rIds, input.headerMobile, input.headerEmail) +
    `</w:hdr>`;
  zip.file("word/header1.xml", headerXml);
  zip.file("word/footer1.xml", UNIVERSAL_FOOTER_XML);
  return sectPrAndClose.replace(/w:top="\d+"/, 'w:top="2260"');
}

function resolveDocxMetaFields(
  kind: "MONTHLY" | "SECURITY_GUARD" | "PER_DAY",
  input: QuotationDocxInput
): IQuotationMetaField[] {
  if (Array.isArray(input.metaFields) && input.metaFields.length > 0) {
    return input.metaFields.filter(
      (f) =>
        f.enabled !== false &&
        (String(f.label || "").trim().length > 0 || String(f.value || "").trim().length > 0)
    );
  }
  if (kind === "SECURITY_GUARD") {
    return [
      { id: "quotationNo", label: "QUOTATION NO.", value: input.quotationNo, enabled: true },
      { id: "dateLabel", label: "DATE", value: input.dateLabel, enabled: true },
      { id: "toName", label: "TO", value: input.toName, enabled: true },
      { id: "email", label: "EMAIL", value: input.email || input.mobile || input.siteName, enabled: true },
      { id: "workType", label: "WORK TYPE", value: input.workType || "Security Guard", enabled: true },
      { id: "dutyBasis", label: "DUTY BASIS", value: input.dutyBasis || "08 hours/day | 26 days/month", enabled: true },
    ];
  }
  if (kind === "PER_DAY") {
    return [
      { id: "quotationNo", label: "QUOTATION NO.", value: input.quotationNo, enabled: true },
      { id: "dateLabel", label: "DATE", value: input.dateLabel, enabled: true },
      { id: "toName", label: "TO", value: input.toName, enabled: true },
      { id: "siteName", label: "SITE", value: input.siteName || input.address, enabled: true },
      { id: "contactPerson", label: "KIND ATTN.", value: input.contactPerson || "Authorized Signatory", enabled: true },
      { id: "mobile", label: "MOBILE", value: input.mobile, enabled: true },
      { id: "dutyBasis", label: "DUTY BASIS", value: input.dutyBasis || "Per day / per head", enabled: true },
      { id: "baseDuty", label: "BASE DUTY", value: input.baseDuty || "12 Hrs / 26 Days", enabled: true },
    ];
  }
  return [
    { id: "quotationNo", label: "QUOTATION NO.", value: input.quotationNo, enabled: true },
    { id: "dateLabel", label: "DATE", value: input.dateLabel, enabled: true },
    { id: "toName", label: "TO", value: input.toName, enabled: true },
    { id: "siteName", label: "SITE", value: input.siteName, enabled: true },
    { id: "address", label: "ADDRESS", value: input.address, enabled: true, fullWidth: true },
    { id: "mobile", label: "MOBILE", value: input.mobile, enabled: true },
    { id: "email", label: "EMAIL", value: input.email, enabled: true },
    { id: "workType", label: "WORK TYPE", value: input.workType, enabled: true },
    { id: "dutyBasis", label: "DUTY BASIS", value: input.dutyBasis, enabled: true },
  ];
}

function packDocxMetaRows(
  fields: IQuotationMetaField[]
): Array<
  | { kind: "full"; field: IQuotationMetaField }
  | { kind: "pair"; left: IQuotationMetaField; right: IQuotationMetaField }
> {
  const rows: Array<
    | { kind: "full"; field: IQuotationMetaField }
    | { kind: "pair"; left: IQuotationMetaField; right: IQuotationMetaField }
  > = [];
  let pending: IQuotationMetaField | null = null;
  for (const field of fields) {
    if (field.fullWidth) {
      if (pending) {
        rows.push({ kind: "full", field: pending });
        pending = null;
      }
      rows.push({ kind: "full", field });
    } else if (!pending) {
      pending = field;
    } else {
      rows.push({ kind: "pair", left: pending, right: field });
      pending = null;
    }
  }
  if (pending) {
    rows.push({ kind: "full", field: pending });
  }
  return rows;
}

function buildDynamicMetaTableXml(
  kind: "MONTHLY" | "SECURITY_GUARD" | "PER_DAY",
  input: QuotationDocxInput
): string {
  const fields = resolveDocxMetaFields(kind, input);
  if (fields.length === 0) return "";
  const packed = packDocxMetaRows(fields);
  const isMonthly = kind === "MONTHLY";
  const fontSz = kind === "PER_DAY" ? 17 : 18;
  const fillEven = isMonthly ? "EAF1F7" : "EAF2F8";
  const fillOdd = isMonthly ? "F4F7FA" : "F5F8FB";
  const leftW = isMonthly ? 5112 : 5097;
  const rightW = isMonthly ? 5126 : 5140;

  const rowsXml = packed
    .map((row, idx) => {
      const fill = idx % 2 === 0 ? fillEven : fillOdd;
      if (row.kind === "full") {
        const label = String(row.field.label || "").trim();
        const value = String(row.field.value || "");
        const cellXml = isMonthly
          ? buildInfoCellXml(label, value, fill, 10238, 2)
          : buildCompactMetaCellXml(label, value, fill, 10237, fontSz, 2);
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cellXml}</w:tr>`;
      }
      const lLabel = String(row.left.label || "").trim();
      const lVal = String(row.left.value || "");
      const rLabel = String(row.right.label || "").trim();
      const rVal = String(row.right.value || "");
      const leftXml = isMonthly
        ? buildInfoCellXml(lLabel, lVal, fill, leftW)
        : buildCompactMetaCellXml(lLabel, lVal, fill, leftW, fontSz);
      const rightXml = isMonthly
        ? buildInfoCellXml(rLabel, rVal, fill, rightW)
        : buildCompactMetaCellXml(rLabel, rVal, fill, rightW, fontSz);
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${leftXml}${rightXml}</w:tr>`;
    })
    .join("");

  const borders = isMonthly ? "" : BREAKDOWN_TABLE_BORDERS;
  return (
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/>${borders}</w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="5119"/><w:gridCol w:w="5119"/></w:tblGrid>` +
    `${rowsXml}</w:tbl>`
  );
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
  const { templateBuffer, prefixUpToBody, redLine2, sectPrAndClose } = getTemplateParts();
  const zip = new PizZip(templateBuffer);
  const letterheadRIds = attachLetterheadMediaToZip(zip, "word/_rels/document.xml.rels", false);
  const letterheadXml = buildOfficialLetterheadXml(
    letterheadRIds,
    input.headerMobile,
    input.headerEmail
  );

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
  const spacerAfter = Math.max(240, 2100 - extraRowsPenalty);

  const titleBannerXml =
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="32"/></w:rPr><w:t>${escXml(input.titleLine1 || "MANPOWER SUPPLY QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:i w:val="0"/><w:color w:val="1C4475"/><w:sz w:val="30"/></w:rPr><w:t>${escXml(input.titleLine2 || "QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="60" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="C83B50"/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${escXml(input.servicesHeadline || "SECURITY GUARD  |  SECURITY SUPERVISOR")}</w:t></w:r></w:p>`;

  const clientInfoTableXml = buildDynamicMetaTableXml("MONTHLY", input);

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
    prefixUpToBody +
    letterheadXml +
    titleBannerXml +
    redLine2 +
    clientInfoTableXml +
    introSectionXml +
    rateTableXml +
    notesAndTermsXml +
    sectPrAndClose;

  zip.file("word/document.xml", nextDocumentXml);
  zip.file("word/footer1.xml", UNIVERSAL_FOOTER_XML);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

interface HeaderTemplateParts {
  templateBuffer: Buffer;
  prefixUpToBody: string;
  sectPrAndClose: string;
}

const headerTemplateCache = new Map<string, HeaderTemplateParts>();

function getHeaderBodyTemplateParts(filename: string): HeaderTemplateParts {
  const cached = headerTemplateCache.get(filename);
  if (cached) return cached;

  const templateBuffer = fs.readFileSync(resolveTemplatePath(filename));
  const zip = new PizZip(templateBuffer);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) {
    throw new Error(`Invalid Word template (${filename}): missing word/document.xml`);
  }

  const bodyStartIdx = docXml.indexOf("<w:body>");
  if (bodyStartIdx === -1) {
    throw new Error(`Unexpected Word template structure (${filename}): missing <w:body>`);
  }
  const sectIdx = docXml.indexOf("<w:sectPr");
  if (sectIdx === -1) {
    throw new Error(`Unexpected Word template structure (${filename}): missing <w:sectPr>`);
  }

  const parts: HeaderTemplateParts = {
    templateBuffer,
    prefixUpToBody: docXml.slice(0, bodyStartIdx + "<w:body>".length),
    sectPrAndClose: docXml.slice(sectIdx),
  };
  headerTemplateCache.set(filename, parts);
  return parts;
}

function buildHeaderBannerTitleXml(
  titleLine1: string,
  titleLine2: string,
  servicesHeadline: string
): string {
  return (
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="80" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="32"/></w:rPr><w:t>${escXml(titleLine1 || "MANPOWER SUPPLY QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="32"/></w:rPr><w:t>${escXml(titleLine2 || "QUOTATION")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="160" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/><w:pBdr><w:bottom w:val="single" w:sz="9" w:space="4" w:color="D92E50"/></w:pBdr></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="D92E50"/><w:sz w:val="24"/></w:rPr><w:t>${escXml(servicesHeadline)}</w:t></w:r></w:p>`
  );
}

function buildCompactMetaCellXml(
  label: string,
  value: string,
  fillHex: string,
  widthDxa: number,
  fontSz = 18,
  gridSpan = 1
): string {
  const spanXml = gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : "";
  return (
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widthDxa}"/>${spanXml}<w:vAlign w:val="center"/>` +
    `<w:shd w:fill="${fillHex}" w:val="clear"/>` +
    `<w:tcMar><w:top w:w="78" w:type="dxa"/><w:start w:w="95" w:type="dxa"/><w:bottom w:w="78" w:type="dxa"/><w:end w:w="95" w:type="dxa"/></w:tcMar></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="${fontSz}"/></w:rPr><w:t>${escXml(label)}</w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve"> ${escXml(value || "—")}</w:t></w:r>` +
    `</w:p></w:tc>`
  );
}

const BREAKDOWN_TABLE_BORDERS =
  `<w:tblBorders><w:top w:val="single" w:sz="5" w:color="C4D3E0"/><w:left w:val="single" w:sz="5" w:color="C4D3E0"/>` +
  `<w:bottom w:val="single" w:sz="5" w:color="C4D3E0"/><w:right w:val="single" w:sz="5" w:color="C4D3E0"/>` +
  `<w:insideH w:val="single" w:sz="5" w:color="C4D3E0"/><w:insideV w:val="single" w:sz="5" w:color="C4D3E0"/></w:tblBorders>`;

function getRowVisualStyle(rowStyle?: BreakdownRowStyle): {
  fillHex: string;
  isSummary: boolean;
  topBorderXml: string;
} {
  switch (rowStyle) {
    case "SUBTOTAL":
      return {
        fillHex: "F5F8FB",
        isSummary: true,
        topBorderXml: `<w:tcBorders><w:top w:val="single" w:sz="9" w:color="1F497D"/></w:tcBorders>`,
      };
    case "HIGHLIGHT":
      return {
        fillHex: "EAF2F8",
        isSummary: true,
        topBorderXml: `<w:tcBorders><w:top w:val="single" w:sz="9" w:color="1F497D"/></w:tcBorders>`,
      };
    case "GRAND_TOTAL":
      return {
        fillHex: "DDE9F2",
        isSummary: true,
        topBorderXml: `<w:tcBorders><w:top w:val="single" w:sz="9" w:color="1F497D"/></w:tcBorders>`,
      };
    default:
      return { fillHex: "FFFFFF", isSummary: false, topBorderXml: "" };
  }
}

function buildBreakdownHeaderCellXml(label: string, widthDxa: number, align: "left" | "center"): string {
  const lines = String(label || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const runs =
    lines.length > 1
      ? lines.map((line, i) => (i > 0 ? `<w:br/><w:t>${escXml(line)}</w:t>` : `<w:t>${escXml(line)}</w:t>`)).join("")
      : `<w:t>${escXml(label)}</w:t>`;

  return (
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widthDxa}"/><w:shd w:fill="1F497D" w:val="clear"/>` +
    `<w:tcMar><w:top w:w="100" w:type="dxa"/><w:start w:w="95" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:end w:w="95" w:type="dxa"/></w:tcMar>` +
    `<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${align}"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="FFFFFF"/><w:sz w:val="18"/></w:rPr>${runs}</w:r></w:p></w:tc>`
  );
}

function buildBreakdownCellXml(
  text: string,
  widthDxa: number,
  fillHex: string,
  topBorderXml: string,
  align: "left" | "center" | "right",
  bold: boolean,
  colorHex: string
): string {
  return (
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${widthDxa}"/><w:shd w:fill="${fillHex}" w:val="clear"/>` +
    `<w:tcMar><w:top w:w="78" w:type="dxa"/><w:start w:w="95" w:type="dxa"/><w:bottom w:w="78" w:type="dxa"/><w:end w:w="95" w:type="dxa"/></w:tcMar>` +
    `<w:vAlign w:val="center"/>${topBorderXml}</w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${align}"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/>${bold ? "<w:b/>" : '<w:b w:val="0"/>'}<w:i w:val="0"/><w:color w:val="${colorHex}"/><w:sz w:val="18"/></w:rPr><w:t>${escXml(text)}</w:t></w:r></w:p></w:tc>`
  );
}

function buildBasicTermsAndSignatoryXml(
  terms: string[],
  closingText: string,
  signatoryOrg: string,
  signatoryLine: string,
  spacerBeforeSignatoryDxa: number
): string {
  const termsList = (
    terms && terms.length > 0
      ? terms
      : [
          "Billing will be based on actual deployed manpower and certified attendance.",
          "Payment is due within 30 days against invoice and attendance confirmation.",
        ]
  ).filter((t) => String(t).trim().length > 0);

  return (
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="120" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="2F6F98"/><w:sz w:val="24"/></w:rPr><w:t>BASIC TERMS</w:t></w:r></w:p>` +
    termsList
      .map((term) => {
        const cleanTerm = term.trim().startsWith("•") ? term.trim() : `• ${term.trim()}`;
        return (
          `<w:p><w:pPr><w:spacing w:before="0" w:after="22" w:line="240" w:lineRule="auto"/><w:ind w:left="245" w:hanging="173"/></w:pPr>` +
          `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(cleanTerm)}</w:t></w:r></w:p>`
        );
      })
      .join("") +
    `<w:p><w:pPr><w:spacing w:before="20" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="18"/></w:rPr><w:t>${escXml(closingText || "We look forward to your confirmation.")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="${spacerBeforeSignatoryDxa}" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="20"/></w:rPr><w:t>${escXml(signatoryOrg || "For ADVANCE CORPORATE SECURITY")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="20" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="right"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="19"/></w:rPr><w:t>${escXml(signatoryLine || "Jai Gopal Roy | Proprietor / Authorized Signatory")}</w:t></w:r></w:p>`
  );
}

/**
 * Generates an exact-replica Word (.docx) buffer for "Only For Security Guard Quotation"
 * (With Bonus cost breakdown template) preserving header logo, Georgia typography,
 * 3-column statutory cost breakdown table, and footer.
 */
export function buildSecurityGuardQuotationDocxBuffer(input: QuotationDocxInput): Buffer {
  const { templateBuffer, prefixUpToBody, sectPrAndClose } = getHeaderBodyTemplateParts(
    "security-guard-quotation-base.docx"
  );
  const zip = new PizZip(templateBuffer);

  const rows: IQuotationBreakdownRow[] =
    input.breakdownRows && input.breakdownRows.length > 0
      ? input.breakdownRows
      : [
          { particulars: "Minimum Wages", rateOrSlab: "Monthly wage", amountText: "26,624.00", rowStyle: "NORMAL" },
          { particulars: "Total", rateOrSlab: "-", amountText: "26,624.00", rowStyle: "SUBTOTAL" },
        ];

  const termsCount = (input.terms || []).filter((t) => String(t).trim().length > 0).length || 3;
  const spacerBeforeSig = Math.max(
    280,
    1400 - Math.max(0, rows.length - 10) * 240 - Math.max(0, termsCount - 3) * 200
  );

  const titleXml = buildHeaderBannerTitleXml(
    input.titleLine1 || "MANPOWER SUPPLY QUOTATION",
    input.titleLine2 || "QUOTATION",
    input.servicesHeadline || "SECURITY GUARD | MANPOWER DEPLOYMENT"
  );

  const metaTableXml = buildDynamicMetaTableXml("SECURITY_GUARD", input);

  const introXml =
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="22"/></w:rPr><w:t>${escXml(input.salutation || "Dear Sir / Madam,")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="250" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="18"/></w:rPr><w:t>${escXml(input.introText)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="120" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="2F6F98"/><w:sz w:val="24"/></w:rPr><w:t>COMMERCIAL RATE</w:t></w:r></w:p>`;

  const tableRowsXml = rows
    .map((r) => {
      const style = getRowVisualStyle(r.rowStyle);
      const textColor = style.isSummary ? "1F497D" : "263A50";
      return (
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        buildBreakdownCellXml(r.particulars, 5328, style.fillHex, style.topBorderXml, "left", style.isSummary, textColor) +
        buildBreakdownCellXml(r.rateOrSlab || "-", 2448, style.fillHex, style.topBorderXml, "center", style.isSummary, textColor) +
        buildBreakdownCellXml(r.amountText || "0.00", 2462, style.fillHex, style.topBorderXml, "right", true, textColor) +
        `</w:tr>`
      );
    })
    .join("");

  const breakdownTableXml =
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/>` +
    `${BREAKDOWN_TABLE_BORDERS}</w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="5328"/><w:gridCol w:w="2448"/><w:gridCol w:w="2462"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:tblHeader w:val="true"/><w:cantSplit/></w:trPr>` +
    buildBreakdownHeaderCellXml("PARTICULARS", 5328, "left") +
    buildBreakdownHeaderCellXml("RATE / SLAB", 2448, "center") +
    buildBreakdownHeaderCellXml("AMOUNT (INR)", 2462, "center") +
    `</w:tr>${tableRowsXml}</w:tbl>`;

  const notesXml =
    `<w:p><w:pPr><w:spacing w:before="100" w:after="40" w:line="250" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">GST: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.gstNote || "Extra as applicable, as per Government rules.")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="250" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">Included in the rate: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.includedNote)}</w:t></w:r></w:p>`;

  const nextSectPrAndClose = applyOfficialHeader1AndFooter(zip, sectPrAndClose, input);
  const nextDocXml =
    prefixUpToBody +
    titleXml +
    metaTableXml +
    introXml +
    breakdownTableXml +
    notesXml +
    buildBasicTermsAndSignatoryXml(
      input.terms,
      input.closingText,
      input.signatoryOrg,
      input.signatoryLine,
      spacerBeforeSig
    ) +
    nextSectPrAndClose;

  zip.file("word/document.xml", nextDocXml);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

/**
 * Generates an exact-replica Word (.docx) buffer for "Per Day Basis Quotation"
 * (multi-role daily & monthly breakdown matrix) preserving header logo, crimson accent
 * numbers on summary rows, dynamic 1..N role columns, and footer.
 */
export function buildPerDayQuotationDocxBuffer(input: QuotationDocxInput): Buffer {
  const { templateBuffer, prefixUpToBody, sectPrAndClose } = getHeaderBodyTemplateParts(
    "per-day-quotation-base.docx"
  );
  const zip = new PizZip(templateBuffer);

  const columns =
    input.roleColumns && input.roleColumns.length > 0
      ? input.roleColumns.map((c) => String(c || "").trim()).filter(Boolean)
      : ["HOUSEKEEPING", "HOUSEKEEPING\nSUPERVISOR"];
  const colCount = Math.max(1, columns.length);
  const totalWidth = 10238;
  const partWidth = colCount <= 2 ? 5328 : Math.max(3400, totalWidth - colCount * 1650);
  const remaining = totalWidth - partWidth;
  const baseColWidth = Math.floor(remaining / colCount);
  const colWidths = columns.map((_, idx) =>
    idx === colCount - 1 ? remaining - baseColWidth * (colCount - 1) : baseColWidth
  );

  const rows: IQuotationBreakdownRow[] =
    input.breakdownRows && input.breakdownRows.length > 0
      ? input.breakdownRows
      : [
          {
            particulars: "BASIC CHARGES AS PER GOVT. RULES",
            values: columns.map(() => "645"),
            rowStyle: "NORMAL",
          },
          {
            particulars: "GRAND TOTAL - 12 HRS / 26 DAYS",
            values: columns.map(() => "24,232"),
            rowStyle: "GRAND_TOTAL",
          },
        ];

  const termsCount = (input.terms || []).filter((t) => String(t).trim().length > 0).length || 3;
  const spacerBeforeSig = Math.max(
    240,
    900 - Math.max(0, rows.length - 10) * 200 - Math.max(0, termsCount - 3) * 180
  );

  const titleXml = buildHeaderBannerTitleXml(
    input.titleLine1 || "MANPOWER SUPPLY QUOTATION",
    input.titleLine2 || "QUOTATION",
    input.servicesHeadline || columns.map((c) => c.replace(/\s+/g, " ").toUpperCase()).join(" | ")
  );

  const metaTableXml = buildDynamicMetaTableXml("PER_DAY", input);

  const introXml =
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="80" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="1F497D"/><w:sz w:val="23"/></w:rPr><w:t>${escXml(input.salutation || "Dear Sir/Madam,")}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="250" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="18"/></w:rPr><w:t>${escXml(input.introText)}</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:keepNext/><w:spacing w:before="140" w:after="120" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="2F6F98"/><w:sz w:val="24"/></w:rPr><w:t>COMMERCIAL RATE</w:t></w:r></w:p>`;

  const tableRowsXml = rows
    .map((r) => {
      const style = getRowVisualStyle(r.rowStyle);
      const particularsColor = style.isSummary ? "1F497D" : "263A50";
      const valueColor = style.isSummary ? "D92E50" : "263A50";
      const topBdr =
        style.isSummary && String(r.particulars).trim().toLowerCase() !== "total"
          ? style.topBorderXml
          : "";
      const rowValues = Array.isArray(r.values) ? r.values : [];
      return (
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        buildBreakdownCellXml(
          r.particulars,
          partWidth,
          style.fillHex,
          topBdr,
          "left",
          style.isSummary,
          particularsColor
        ) +
        colWidths
          .map((w, idx) =>
            buildBreakdownCellXml(
              rowValues[idx] ?? "-",
              w,
              style.fillHex,
              topBdr,
              "center",
              style.isSummary,
              valueColor
            )
          )
          .join("") +
        `</w:tr>`
      );
    })
    .join("");

  const gridColsXml =
    `<w:gridCol w:w="${partWidth}"/>` +
    colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");

  const breakdownTableXml =
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/>` +
    `${BREAKDOWN_TABLE_BORDERS}</w:tblPr>` +
    `<w:tblGrid>${gridColsXml}</w:tblGrid>` +
    `<w:tr><w:trPr><w:tblHeader w:val="true"/><w:cantSplit/></w:trPr>` +
    buildBreakdownHeaderCellXml("PARTICULARS", partWidth, "left") +
    columns.map((col, idx) => buildBreakdownHeaderCellXml(col, colWidths[idx]!, "center")).join("") +
    `</w:tr>${tableRowsXml}</w:tbl>`;

  const optionalDailyXml = input.quotedDailyRateNote?.trim()
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>` +
      `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">QUOTED DAILY RATE: </w:t></w:r>` +
      `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.quotedDailyRateNote.trim())}</w:t></w:r></w:p>`
    : "";

  const optionalMonthlyXml = input.monthlyBillingNote?.trim()
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>` +
      `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.monthlyBillingHeading || "MONTHLY BILLING (26 DAYS):")}</w:t></w:r></w:p>` +
      `<w:p><w:pPr><w:spacing w:before="0" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>` +
      `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.monthlyBillingNote.trim())}</w:t></w:r></w:p>`
    : "";

  const notesXml =
    `<w:p><w:pPr><w:spacing w:before="100" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">GST: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.gstNote || "Extra as applicable, as per Government rules.")}</w:t></w:r></w:p>` +
    optionalDailyXml +
    optionalMonthlyXml +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">Included in the rate: </w:t></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial"/><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="263A50"/><w:sz w:val="17"/></w:rPr><w:t>${escXml(input.includedNote || "Statutory compliance and manpower service support as applicable.")}</w:t></w:r></w:p>`;

  const nextSectPrAndClose = applyOfficialHeader1AndFooter(zip, sectPrAndClose, input);
  const nextDocXml =
    prefixUpToBody +
    titleXml +
    metaTableXml +
    introXml +
    breakdownTableXml +
    notesXml +
    buildBasicTermsAndSignatoryXml(
      input.terms,
      input.closingText,
      input.signatoryOrg,
      input.signatoryLine,
      spacerBeforeSig
    ) +
    nextSectPrAndClose;

  zip.file("word/document.xml", nextDocXml);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

export function buildQuotationDocxBuffer(quotationType: string, input: QuotationDocxInput): Buffer {
  const kind = String(quotationType || "MONTHLY").trim().toUpperCase();
  if (kind === "SECURITY_GUARD") {
    return buildSecurityGuardQuotationDocxBuffer(input);
  }
  if (kind === "PER_DAY") {
    return buildPerDayQuotationDocxBuffer(input);
  }
  return buildMonthlyQuotationDocxBuffer(input);
}
