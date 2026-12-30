/**
 * ============================================================
 * ADVANCE CORPORATE SECURITY (ACS) — UNIFIED GOOGLE SHEETS WEBHOOK (v2)
 * Multi-Tab Sync + Smart Deduplication + Instant WhatsApp Reminders
 *   1. "job applications"    (Candidate applications from Careers hub)
 *   2. "Service Inquiries"   (Client service quotes & callbacks)
 *   3. "ITI Technical Leads" (Mirror tab for ITI pSEO instant quotes)
 *   4. "Posted Jobs"         (Job postings from /post-job)
 *   5. "WhatsApp Messages"   (Official WhatsApp Desk intent enquiries + INSTANT ALARM)
 *   6. "Contact Leads"       (General contact queries)
 * ============================================================
 * Target Spreadsheet: "ACS-leads" (ID: 1jDNNjOb7xe1Dvqs08buVIgH6RPLtpSVBUYJup7pH-3w)
 * Zero GCP / Zero Paid Tools / Zero Monthly Cost
 *
 * ONE-TIME SETUP FOR INSTANT GOOGLE TASKS + CALENDAR PHONE ALARMS:
 *   1. Paste this entire file into Apps Script Editor for "ACS-leads".
 *   2. Left sidebar -> "Services (+)" -> Select "Google Tasks API" -> Click "Add".
 *   3. Select "testReminderSetup" in the top toolbar -> click "Run" once manually
 *      to grant Calendar + Tasks permissions and confirm your phone buzzes.
 *   4. Deploy -> Manage deployments -> Edit (pencil icon) -> Version: "New version"
 *      -> Click "Deploy" (KEEPS YOUR EXISTING WEBHOOK URL UNCHANGED!).
 *   5. No 5-minute polling trigger is needed — doPost() fires INSTANTLY!
 * ============================================================
 */

// ─── Configuration ───────────────────────────────────────────
var SPREADSHEET_ID = "1jDNNjOb7xe1Dvqs08buVIgH6RPLtpSVBUYJup7pH-3w";
var TIMEZONE = "Asia/Kolkata";

// Alert toggles (per your requirement: WhatsApp Messages ON, other tabs OFF for now)
var ENABLE_WHATSAPP_REMINDER = true;
var ENABLE_OTHER_TABS_REMINDER = false;
var REMINDER_DELAY_MINS = 1; // Calendar popup buzzes ~1 minute after lead arrives
var WHATSAPP_DEDUPE_WINDOW_MS = 2 * 60 * 1000; // 2-minute window for identical retries/double-clicks

// ─── POST Webhook Handler ────────────────────────────────────
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (err) {
    return jsonResponse({ status: "error", message: "Server busy, lock timeout" });
  }

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ status: "error", message: "Empty request body" });
    }

    var ss = resolveSpreadsheet();
    if (!ss) {
      return jsonResponse({
        status: "error",
        message: "Could not open ACS-leads spreadsheet. Verify SPREADSHEET_ID."
      });
    }

    var data = JSON.parse(e.postData.contents);
    var now = new Date();
    var timestamp =
      cleanStr(data.submittedAt) ||
      Utilities.formatDate(now, TIMEZONE, "dd/MM/yyyy, hh:mm:ss a") + " IST";
    var type = cleanStr(data.type || "contact").toLowerCase();

    // Guard against completely empty payloads (prevents blank timestamp-only rows)
    var hasAnyIdentity = Boolean(
      cleanStr(data.name) ||
      cleanStr(data.fullName) ||
      cleanStr(data.firstName) ||
      cleanStr(data.applicantName) ||
      cleanStr(data.phone) ||
      cleanStr(data.contactNumber) ||
      cleanStr(data.applicantPhone) ||
      cleanStr(data.email) ||
      cleanStr(data.applicantEmail) ||
      cleanStr(data.jobTitle) ||
      cleanStr(data.title)
    );
    if (!hasAnyIdentity) {
      return jsonResponse({
        status: "ignored",
        message: "Empty payload ignored (no name, phone, email, or title)."
      });
    }

    // ─────────────────────────────────────────────────────────
    // TAB 1: Job Applications
    // ─────────────────────────────────────────────────────────
    if (
      type === "job_application" ||
      type === "application" ||
      type === "career" ||
      type === "job_apply"
    ) {
      var sheetApps = getOrCreateSheet(ss, "job applications", [
        "Date & Time",
        "Job Applied For",
        "Job City / Location",
        "Applicant Full Name",
        "Phone Number",
        "Email Address",
        "Current City / Area",
        "Total Experience",
        "Highest Qualification",
        "Candidate Notes / Message",
        "Application ID",
        "Job ID",
        "Source",
        "Hiring Status"
      ]);

      var recordId = cleanStr(data.id || data.applicationId);
      var appEmail = cleanStr(data.applicantEmail || data.email);
      var appPhone = cleanStr(data.applicantPhone || data.phone);

      if (isDuplicateByIdOrContact(sheetApps, recordId, appEmail, appPhone)) {
        return jsonResponse({
          status: "success",
          message: "Duplicate job application ignored (already logged)",
          tab: sheetApps.getName(),
          id: recordId
        });
      }

      sheetApps.appendRow([
        timestamp,
        cleanStr(data.jobTitle) || "General Application",
        cleanStr(data.jobCity || data.city) || "Pan-India",
        cleanStr(data.applicantName || data.name),
        safePhoneCell(appPhone),
        appEmail,
        cleanStr(data.applicantCity || data.city) || "—",
        cleanStr(data.applicantExperience || data.experience) || "Fresher",
        cleanStr(data.applicantQualification || data.qualification) || "10th Pass",
        cleanStr(data.message || data.notes) || "—",
        recordId,
        cleanStr(data.jobId) || "general",
        cleanStr(data.source) || "Careers Hub",
        "New / Pending Review"
      ]);
      formatLastRow(sheetApps);

      return jsonResponse({
        status: "success",
        message: "Job application logged in 'job applications'",
        tab: sheetApps.getName(),
        id: recordId
      });
    }

    // ─────────────────────────────────────────────────────────
    // TAB 2: Service Inquiries (+ ITI Technical Leads mirror)
    // ─────────────────────────────────────────────────────────
    if (type === "inquiry" || type === "service_inquiry") {
      var sheetInquiry = getOrCreateSheet(ss, "Service Inquiries", [
        "Date & Time",
        "Full Name",
        "Phone Number",
        "Email Address",
        "Service Required",
        "City / Location",
        "Manpower Count",
        "Duration",
        "Message / Requirements",
        "Inquiry ID",
        "Source"
      ]);

      var inquiryId = cleanStr(data.id || data.inquiryId || data.leadId);
      var inqName =
        cleanStr(data.name) ||
        cleanStr((cleanStr(data.firstName) + " " + cleanStr(data.lastName)).trim());
      var inqPhone = cleanStr(data.phone);
      var inqEmail = cleanStr(data.email);

      if (isDuplicateByIdOrContact(sheetInquiry, inquiryId, inqEmail, inqPhone)) {
        return jsonResponse({
          status: "success",
          message: "Duplicate inquiry ignored (already recorded)",
          tab: sheetInquiry.getName(),
          id: inquiryId
        });
      }

      sheetInquiry.appendRow([
        timestamp,
        inqName,
        safePhoneCell(inqPhone),
        inqEmail,
        cleanStr(data.service),
        cleanStr(data.city),
        cleanStr(data.manpowerCount),
        cleanStr(data.duration),
        cleanStr(data.message),
        inquiryId,
        cleanStr(data.source) || "Website"
      ]);
      formatLastRow(sheetInquiry);

      // Mirror ITI / PM-SETU technical leads into dedicated tab
      if (cleanStr(data.funnelCategory).toLowerCase() === "iti_technical") {
        var sheetIti = getOrCreateSheet(ss, "ITI Technical Leads", [
          "Date & Time",
          "Contact Name",
          "Company / Organization",
          "Phone / WhatsApp",
          "Email Address",
          "ITI Trade / Service",
          "City & Industrial Zone",
          "State",
          "Headcount",
          "Funnel / Magnet",
          "Assigned Owner",
          "Source",
          "Landing URL",
          "Inquiry ID",
          "Requirements / Notes"
        ]);
        if (!isDuplicateByIdOrContact(sheetIti, inquiryId, inqEmail, inqPhone)) {
          sheetIti.appendRow([
            timestamp,
            cleanStr(data.contactName || data.name),
            cleanStr(data.organization),
            safePhoneCell(inqPhone),
            inqEmail,
            cleanStr(data.itiTrade || data.service),
            cleanStr(data.city || data.industrialZone),
            cleanStr(data.state),
            cleanStr(data.manpowerCount),
            cleanStr(data.leadMagnet || data.formType),
            cleanStr(data.assignedOwner),
            cleanStr(data.source) || "ITI pSEO Funnel",
            cleanStr(data.landingUrl),
            inquiryId,
            cleanStr(data.message)
          ]);
          formatLastRow(sheetIti);
        }
      }

      if (ENABLE_OTHER_TABS_REMINDER) {
        safeCreateReminder(
          "B2B INQUIRY: " + (inqName || "Lead") + " (" + inqPhone + ") — " + cleanStr(data.service),
          "Inquiry ID: " + (inquiryId || "N/A") +
            "\nDate & Time: " + timestamp +
            "\nName: " + inqName +
            "\nPhone: " + formatDisplayPhone(inqPhone) +
            "\nEmail: " + (inqEmail || "—") +
            "\nService: " + (cleanStr(data.service) || "—") +
            "\nLocation: " + (cleanStr(data.city) || "—") +
            "\nHeadcount: " + (cleanStr(data.manpowerCount) || "—") +
            "\nSource: " + (cleanStr(data.source) || "Website")
        );
      }

      return jsonResponse({
        status: "success",
        message: "Service inquiry recorded in 'Service Inquiries'",
        tab: sheetInquiry.getName(),
        id: inquiryId
      });
    }

    // ─────────────────────────────────────────────────────────
    // TAB 3: Posted Jobs
    // ─────────────────────────────────────────────────────────
    if (type === "job_post" || type === "post_job") {
      var sheetJobs = getOrCreateSheet(ss, "Posted Jobs", [
        "Date & Time",
        "Job Title",
        "Category",
        "City",
        "Locality",
        "Work Location Type",
        "Vacancies",
        "Job Type",
        "Contractual",
        "Salary Range",
        "Incentives",
        "Shift",
        "Working Days",
        "Deposit Required",
        "Deposit Details",
        "Gender",
        "Qualification",
        "Experience",
        "Skills Required",
        "Assets Needed",
        "Documents Required",
        "Job Description",
        "Record ID",
        "Source"
      ]);

      var jobId = cleanStr(data.id || data._id);
      if (jobId && isDuplicateByIdOrContact(sheetJobs, jobId, "", "")) {
        return jsonResponse({
          status: "success",
          message: "Duplicate job post ignored (already recorded)",
          tab: sheetJobs.getName(),
          id: jobId
        });
      }

      var salaryStr =
        (data.salaryMin ? "₹" + Number(data.salaryMin).toLocaleString() : "") +
        (data.salaryMax ? " - ₹" + Number(data.salaryMax).toLocaleString() + " / month" : "");

      sheetJobs.appendRow([
        timestamp,
        cleanStr(data.jobTitle || data.title),
        cleanStr(data.jobCategory || data.category),
        cleanStr(data.city),
        cleanStr(data.locality),
        cleanStr(data.workLocationType) || "Work from Office",
        cleanStr(data.vacancy),
        cleanStr(data.jobType) || "Full-time",
        data.isContractual ? "Yes (Contractual)" : "No",
        salaryStr,
        cleanStr(data.incentives || data.incentivesText) || "None",
        cleanStr(data.shift) || "Day",
        cleanStr(data.workingDays) || "6 Days Working",
        data.requiresDeposit ? "Yes" : "No",
        cleanStr(data.depositDetails),
        cleanStr(data.gender) || "Any",
        cleanStr(data.qualification),
        cleanStr(data.experience),
        cleanStr(data.skills),
        cleanStr(data.assetsNeeded),
        cleanStr(data.documentsRequired),
        cleanStr(data.description),
        jobId,
        cleanStr(data.source) || "ACS Web Portal"
      ]);
      formatLastRow(sheetJobs);

      return jsonResponse({
        status: "success",
        message: "Job post recorded in 'Posted Jobs'",
        tab: sheetJobs.getName(),
        id: jobId
      });
    }

    // ─────────────────────────────────────────────────────────
    // TAB 4: WhatsApp Messages + INSTANT TASKS & CALENDAR ALARM
    // ─────────────────────────────────────────────────────────
    if (
      type === "whatsapp_message" ||
      type === "whatsapp" ||
      type === "whatsapp_inquiry" ||
      type === "whatsapp_enquiry" ||
      type === "whatsapp_lead"
    ) {
      var waHeaders = [
        "Date & Time",
        "Full Name",
        "Phone Number",
        "Intent Category",
        "Service Required",
        "Deployment Location",
        "Headcount / Requirement",
        "Organization / Premises",
        "City",
        "Source",
        "Lead ID",
        "Reminder Status"
      ];
      var sheetWA = getOrCreateSheet(ss, "WhatsApp Messages", waHeaders);
      // Safely appends "Lead ID" and "Reminder Status" columns without shifting existing 43 rows
      ensureHeaders(sheetWA, waHeaders, "#0B1B3D");

      var waName =
        cleanStr(data.name || data.fullName) ||
        cleanStr((cleanStr(data.firstName) + " " + cleanStr(data.lastName)).trim()) ||
        "WhatsApp Visitor";
      var waPhone = cleanStr(data.phone || data.contactNumber);
      var waIntent = (cleanStr(data.intent) || "SECURITY").toUpperCase();
      var waService = cleanStr(data.service) || "General Enquiry";
      var waLocation = cleanStr(data.deploymentLocation || data.location || data.city) || "Not specified";
      var waHeadcount = cleanStr(data.headcount || data.guardsCount || data.manCount) || "—";
      var waOrg = cleanStr(data.organization || data.premises || data.supportOrg) || "—";
      var waCity = cleanStr(data.city) || waLocation;
      var waSource = cleanStr(data.source) || "WhatsApp Intent Modal";
      var waLeadId = cleanStr(data.id || data.leadId);
      if (!waLeadId) {
        waLeadId = "ACS-WA-" + Utilities.formatDate(now, TIMEZONE, "yyyyMMdd-HHmmss") + "-" + Math.floor(Math.random() * 900 + 100);
      }

      // Smart dedupe: exact Lead ID OR exact same (phone + intent + service + location) within 2 minutes.
      // NEVER drops legitimate follow-ups, different service requests, or repeat visitors later!
      if (
        isWhatsAppDuplicate(waLeadId, waPhone, waIntent, waService, waLocation, now.getTime()) ||
        isLeadIdInSheet(sheetWA, waLeadId)
      ) {
        return jsonResponse({
          status: "success",
          duplicate: true,
          message: "Duplicate WhatsApp retry ignored (already logged)",
          tab: sheetWA.getName(),
          id: waLeadId
        });
      }

      // Save row FIRST (with placeholder Reminder Status), then fire alarm safely
      sheetWA.appendRow([
        timestamp,
        waName,
        safePhoneCell(waPhone),
        waIntent,
        waService,
        waLocation,
        waHeadcount,
        waOrg,
        waCity,
        waSource,
        waLeadId,
        ENABLE_WHATSAPP_REMINDER ? "PENDING" : "DISABLED"
      ]);
      var appendedRow = sheetWA.getLastRow();
      formatLastRow(sheetWA);

      // Remember short-window fingerprint in ScriptProperties / CacheService (auto-expires in 2 mins)
      markWhatsAppFingerprint(waLeadId, waPhone, waIntent, waService, waLocation, now.getTime());

      // Fire instant Google Task + 1-min Calendar popup alarm (WhatsApp ONLY)
      var reminderStatus = "DISABLED";
      if (ENABLE_WHATSAPP_REMINDER) {
        var displayPhone = formatDisplayPhone(waPhone);
        var qtyShort = waHeadcount && waHeadcount !== "—" ? " | Qty: " + waHeadcount : "";
        var alertTitle = "WHATSAPP: " + waName + " (" + displayPhone + ") — " + waIntent + qtyShort;
        var alertNotes = [
          "=== ACS WHATSAPP LEAD ===",
          "Ref ID: " + waLeadId,
          "Time: " + timestamp,
          "Name: " + waName,
          "Mobile: " + displayPhone,
          "Category / Intent: " + waIntent,
          "Service Required: " + waService,
          "Headcount / Qty: " + waHeadcount,
          "Organization / Premises: " + waOrg,
          "Deployment Location: " + waLocation,
          "City: " + waCity,
          "Source: " + waSource,
          "",
          "Open WhatsApp Chat: https://wa.me/" + toIndiaWaDigits(waPhone),
          "Sheet: https://docs.google.com/spreadsheets/d/" + SPREADSHEET_ID
        ].join("\n");

        reminderStatus = safeCreateReminder(alertTitle, alertNotes);
      }

      try {
        sheetWA.getRange(appendedRow, 12).setValue(reminderStatus);
      } catch (statusErr) {}

      return jsonResponse({
        status: "success",
        message: "WhatsApp message recorded in 'WhatsApp Messages'",
        tab: sheetWA.getName(),
        id: waLeadId,
        name: waName,
        phone: waPhone,
        intent: waIntent,
        reminderStatus: reminderStatus
      });
    }

    // ─────────────────────────────────────────────────────────
    // TAB 5: Contact Leads (General Contact Form - Default)
    // ─────────────────────────────────────────────────────────
    var sheetContact = getOrCreateSheet(ss, "Contact Leads", [
      "Date & Time",
      "Full Name",
      "Phone Number",
      "Email Address",
      "Organisation / Company",
      "Service Required",
      "City / Location",
      "Message / Requirements",
      "Lead ID",
      "Source"
    ]);

    var contactId = cleanStr(data.id || data.leadId);
    var contactName =
      cleanStr(data.name) ||
      cleanStr((cleanStr(data.firstName) + " " + cleanStr(data.lastName)).trim());
    var contactPhone = cleanStr(data.phone);
    var contactEmail = cleanStr(data.email);

    if (isDuplicateByIdOrContact(sheetContact, contactId, contactEmail, contactPhone)) {
      return jsonResponse({
        status: "success",
        message: "Duplicate contact lead ignored (already recorded)",
        tab: sheetContact.getName(),
        id: contactId
      });
    }

    sheetContact.appendRow([
      timestamp,
      contactName,
      safePhoneCell(contactPhone),
      contactEmail,
      cleanStr(data.organization),
      cleanStr(data.service),
      cleanStr(data.city),
      cleanStr(data.message),
      contactId,
      cleanStr(data.source) || "Website"
    ]);
    formatLastRow(sheetContact);

    if (ENABLE_OTHER_TABS_REMINDER) {
      safeCreateReminder(
        "CONTACT LEAD: " + (contactName || "Lead") + " (" + contactPhone + ")",
        "Lead ID: " + (contactId || "N/A") +
          "\nTime: " + timestamp +
          "\nName: " + contactName +
          "\nPhone: " + formatDisplayPhone(contactPhone) +
          "\nEmail: " + (contactEmail || "—") +
          "\nService: " + (cleanStr(data.service) || "—") +
          "\nCity: " + (cleanStr(data.city) || "—") +
          "\nMessage: " + (cleanStr(data.message) || "—")
      );
    }

    return jsonResponse({
      status: "success",
      message: "Contact lead recorded in 'Contact Leads'",
      tab: sheetContact.getName(),
      id: contactId
    });
  } catch (error) {
    return jsonResponse({ status: "error", message: error.toString() });
  } finally {
    lock.releaseLock();
  }
}

// ─── GET Handler (Browser Health Check) ───────────────────────
function doGet(e) {
  return jsonResponse({
    status: "active",
    service: "Advance Corporate Security (ACS) Multi-Tab Webhook (v2)",
    timestamp: Utilities.formatDate(new Date(), TIMEZONE, "dd/MM/yyyy, hh:mm:ss a") + " IST",
    spreadsheetId: SPREADSHEET_ID,
    supportedTabs: [
      "job applications",
      "Service Inquiries",
      "ITI Technical Leads",
      "Posted Jobs",
      "WhatsApp Messages",
      "Contact Leads"
    ],
    whatsappReminderEnabled: ENABLE_WHATSAPP_REMINDER,
    otherTabsReminderEnabled: ENABLE_OTHER_TABS_REMINDER,
    tasksApiEnabled: typeof Tasks !== "undefined" && Boolean(Tasks.Tasks),
    message: "Webhook v2 is live and ready to receive submissions."
  });
}

// ─── Instant Google Tasks + Calendar Popup Reminder ──────────
function safeCreateReminder(title, notes) {
  var taskOk = false;
  var calOk = false;
  var errors = [];

  // 1. Google Tasks (instant task in default list)
  try {
    if (typeof Tasks !== "undefined" && Tasks.Tasks) {
      var istDateStr = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
      Tasks.Tasks.insert(
        {
          title: title,
          notes: notes,
          due: istDateStr + "T00:00:00.000Z"
        },
        "@default"
      );
      taskOk = true;
    } else {
      errors.push("Tasks API not enabled");
    }
  } catch (tErr) {
    errors.push("TaskErr: " + tErr.message);
    Logger.log("Tasks insert error: " + tErr.toString());
  }

  // 2. Google Calendar event with popup reminder (~1 minute from now)
  try {
    var start = new Date(Date.now() + REMINDER_DELAY_MINS * 60 * 1000);
    var end = new Date(start.getTime() + 5 * 60 * 1000);
    CalendarApp.getDefaultCalendar()
      .createEvent(title, start, end, { description: notes })
      .addPopupReminder(0);
    calOk = true;
  } catch (cErr) {
    errors.push("CalErr: " + cErr.message);
    Logger.log("Calendar createEvent error: " + cErr.toString());
  }

  if (taskOk && calOk) return "SENT (Task + Calendar)";
  if (calOk) return "SENT (Calendar only — " + errors.join("; ") + ")";
  if (taskOk) return "SENT (Task only — " + errors.join("; ") + ")";
  return "ERROR: " + errors.join("; ");
}

// ─── Run Once Manually to Grant Permissions & Test Phone Buzz ─
function testReminderSetup() {
  var status = safeCreateReminder(
    "TEST WHATSAPP: ACS Alert Check (+91 93314 88999) — MANPOWER | Qty: 10 - 25 Workers",
    "=== ACS REMINDER TEST ===\nIf your phone buzzes ~1 minute from now, Google Tasks + Calendar alerts are working!\nSafe to delete this test task & calendar event."
  );
  Logger.log("testReminderSetup result: " + status);
  return status;
}

// ─── Smart Deduplication Helpers ─────────────────────────────
function isWhatsAppDuplicate(leadId, phone, intent, service, location, nowMs) {
  try {
    var cache = CacheService.getScriptCache();
    if (leadId && cache.get("wa_id_" + leadId)) {
      return true;
    }
    var digits = normalizePhoneDigits(phone);
    if (digits.length >= 10) {
      var fp = Utilities.base64EncodeWebSafe(
        [digits, intent, service, location].join("|").toLowerCase()
      ).slice(0, 120);
      var lastTs = cache.get("wa_fp_" + fp);
      if (lastTs && nowMs - Number(lastTs) < WHATSAPP_DEDUPE_WINDOW_MS) {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

function markWhatsAppFingerprint(leadId, phone, intent, service, location, nowMs) {
  try {
    var cache = CacheService.getScriptCache();
    if (leadId) {
      cache.put("wa_id_" + leadId, "1", 21600); // 6 hours
    }
    var digits = normalizePhoneDigits(phone);
    if (digits.length >= 10) {
      var fp = Utilities.base64EncodeWebSafe(
        [digits, intent, service, location].join("|").toLowerCase()
      ).slice(0, 120);
      cache.put("wa_fp_" + fp, String(nowMs), 180); // 3 minutes
    }
  } catch (e) {}
}

function isLeadIdInSheet(sheet, leadId) {
  if (!leadId || leadId.length < 6) return false;
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;
  var scanCount = Math.min(200, lastRow - 1);
  var startRow = lastRow - scanCount + 1;
  var numCols = sheet.getLastColumn();
  var values = sheet.getRange(startRow, 1, scanCount, numCols).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (values[i].join(" ").indexOf(leadId) !== -1) return true;
  }
  return false;
}

function isDuplicateByIdOrContact(sheet, uniqueId, email, phone) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;

  var checkCount = Math.min(50, lastRow - 1);
  var startRow = lastRow - checkCount + 1;
  var numCols = sheet.getLastColumn();
  var values = sheet.getRange(startRow, 1, checkCount, numCols).getValues();

  var cleanEmail = cleanStr(email).toLowerCase();
  var cleanPhone = normalizePhoneDigits(phone);

  for (var i = values.length - 1; i >= 0; i--) {
    var rowStr = values[i].join(" ");
    if (uniqueId && uniqueId.length > 5 && rowStr.indexOf(uniqueId) !== -1) {
      return true;
    }
    if (cleanEmail && cleanPhone.length >= 10) {
      if (rowStr.toLowerCase().indexOf(cleanEmail) !== -1 && rowStr.indexOf(cleanPhone) !== -1) {
        return true;
      }
    }
  }
  return false;
}

// ─── Spreadsheet Helpers ─────────────────────────────────────
function resolveSpreadsheet() {
  var ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (e) {}
  if (!ss) {
    try {
      ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    } catch (e) {}
  }
  return ss;
}

function getOrCreateSheet(ss, sheetName, headers) {
  var targetNameLower = sheetName.toLowerCase().trim();
  var sheets = ss.getSheets();
  var sheet = null;

  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().toLowerCase().trim() === targetNameLower) {
      sheet = sheets[i];
      break;
    }
  }

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  var defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {}
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    styleHeaderRow(sheet, headers.length, "#0B1B3D");
    sheet.setFrozenRows(1);

    for (var j = 1; j <= headers.length; j++) {
      sheet.setColumnWidth(j, 160);
    }

    var wideHeaders = [
      "Candidate Notes / Message",
      "Message / Requirements",
      "Job Description",
      "Job Applied For",
      "Deployment Location",
      "Headcount / Requirement",
      "Organization / Premises",
      "Reminder Status"
    ];
    for (var k = 0; k < wideHeaders.length; k++) {
      var colIdx = headers.indexOf(wideHeaders[k]) + 1;
      if (colIdx > 0) sheet.setColumnWidth(colIdx, 240);
    }
  }

  return sheet;
}

function ensureHeaders(sheet, headers, headerColor) {
  var currentCols = sheet.getLastColumn();
  if (currentCols < headers.length) {
    for (var c = currentCols + 1; c <= headers.length; c++) {
      sheet.getRange(1, c).setValue(headers[c - 1]);
      sheet.setColumnWidth(c, 190);
    }
    styleHeaderRow(sheet, headers.length, headerColor);
  }
}

function styleHeaderRow(sheet, colCount, headerColor) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange.setBackground(headerColor || "#0B1B3D");
  headerRange.setFontColor("#FFFFFF");
  headerRange.setFontWeight("bold");
  headerRange.setFontFamily("Roboto");
  headerRange.setFontSize(10);
  headerRange.setHorizontalAlignment("center");
  headerRange.setVerticalAlignment("middle");
  sheet.setRowHeight(1, 38);
}

function formatLastRow(sheet) {
  var lastRow = sheet.getLastRow();
  var numCols = sheet.getLastColumn();
  if (lastRow > 1 && numCols > 0) {
    var range = sheet.getRange(lastRow, 1, 1, numCols);
    range.setFontFamily("Roboto");
    range.setFontSize(9);
    range.setVerticalAlignment("middle");
    sheet.setRowHeight(lastRow, 28);
    range.setBackground(lastRow % 2 === 0 ? "#F8FAFC" : "#FFFFFF");
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function cleanStr(val) {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function normalizePhoneDigits(val) {
  var digits = cleanStr(val).replace(/\D/g, "");
  if (digits.length === 12 && digits.indexOf("91") === 0) {
    return digits.slice(2);
  }
  return digits;
}

function safePhoneCell(val) {
  var s = cleanStr(val);
  return s ? "'" + s : "";
}

function formatDisplayPhone(val) {
  var digits = normalizePhoneDigits(val);
  if (digits.length === 10) return "+91 " + digits;
  return cleanStr(val) || "Not provided";
}

function toIndiaWaDigits(val) {
  var digits = normalizePhoneDigits(val);
  if (digits.length === 10) return "91" + digits;
  return digits || "919331488999";
}
