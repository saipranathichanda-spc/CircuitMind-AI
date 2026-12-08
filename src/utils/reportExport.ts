import type {
  DiagnosticsReport,
  FaultSeverity,
  PinoutStatus,
} from "../types/diagnostics";

export interface ReportExportContext {
  report: DiagnosticsReport;
  modelUsed?: string | null;
  problemDescription: string;
  datasheetNames: string[];
  checkedTests: Record<number, boolean>;
  generatedAt?: Date;
}

const SEVERITY_ORDER: Record<FaultSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function buildReportFilename(
  componentName: string | undefined,
  ext: "html" | "md"
): string {
  const slug = (componentName || "circuit")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const datePart = new Date().toISOString().slice(0, 10);
  return `circuitmind-${slug || "report"}-${datePart}.${ext}`;
}

function getNormalizedSections(report: DiagnosticsReport) {
  const faults = Array.isArray(report.faults) ? [...report.faults] : [];
  faults.sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
  );
  const pinoutChecks = Array.isArray(report.pinout_checks)
    ? report.pinout_checks
    : [];
  const multimeterChecks = Array.isArray(report.multimeter_checks)
    ? report.multimeter_checks
    : [];
  const followUpPhotoRequests = Array.isArray(report.follow_up_photo_requests)
    ? report.follow_up_photo_requests
    : [];
  const absMaxWarnings = Array.isArray(
    report.hardware_summary?.absolute_max_warnings
  )
    ? report.hardware_summary.absolute_max_warnings
    : [];

  return {
    faults,
    pinoutChecks,
    multimeterChecks,
    followUpPhotoRequests,
    absMaxWarnings,
  };
}

function severityBadgeStyle(severity: FaultSeverity): string {
  switch (severity) {
    case "CRITICAL":
      return "background:#FEE2E2;color:#991B1B;border:1px solid #FCA5A5;";
    case "HIGH":
      return "background:#FFEDD5;color:#9A3412;border:1px solid #FDBA74;";
    case "MEDIUM":
      return "background:#FEF3C7;color:#92400E;border:1px solid #FDE68A;";
    case "LOW":
    default:
      return "background:#E0F2FE;color:#075985;border:1px solid #BAE6FD;";
  }
}

function pinStatusBadgeStyle(status: PinoutStatus): string {
  switch (status) {
    case "OK":
      return "background:#DCFCE7;color:#166534;border:1px solid #86EFAC;";
    case "FAULT":
      return "background:#FEE2E2;color:#991B1B;border:1px solid #FCA5A5;";
    case "UNCLEAR":
    default:
      return "background:#F1F5F9;color:#475569;border:1px solid #CBD5E1;";
  }
}

export function buildPrintableHtmlReport(
  ctx: ReportExportContext,
  options?: { autoPrint?: boolean }
): string {
  const { report, modelUsed, problemDescription, datasheetNames, checkedTests } =
    ctx;
  const generatedLabel = (ctx.generatedAt || new Date()).toLocaleString();
  const {
    faults,
    pinoutChecks,
    multimeterChecks,
    followUpPhotoRequests,
    absMaxWarnings,
  } = getNormalizedSections(report);

  const componentName =
    report.hardware_summary?.component_name || "Unknown Component";
  const packageType = report.hardware_summary?.package_type || "Unspecified";
  const voltageRange =
    report.hardware_summary?.operating_voltage_range || "See datasheet";

  const faultsHtml =
    faults.length === 0
      ? `<div class="ok-box">No explicit wiring faults were confirmed in the visible breadboard layout. Review the Pinout Verification table and Multimeter Checklist below.</div>`
      : faults
          .map(
            (f) => `
      <article class="fault-card">
        <div class="fault-header">
          <span class="badge" style="${severityBadgeStyle(f.severity)}">${escapeHtml(f.severity)}</span>
          <h3>${escapeHtml(f.title)}</h3>
        </div>
        <div class="fault-grid">
          <div>
            <div class="field-label">Root Cause</div>
            <p>${escapeHtml(f.root_cause)}</p>
          </div>
          <div>
            <div class="field-label fix-label">Step-by-Step Fix</div>
            <p style="white-space:pre-line;">${escapeHtml(f.fix_instruction)}</p>
          </div>
        </div>
      </article>`
          )
          .join("");

  const pinoutRowsHtml =
    pinoutChecks.length === 0
      ? `<tr><td colspan="4" class="empty-cell">No pinout checks recorded.</td></tr>`
      : pinoutChecks
          .map(
            (p) => `
      <tr>
        <td><span class="mono-tag">${escapeHtml(p.component)}</span></td>
        <td>${escapeHtml(p.expected_pinout)}</td>
        <td>${escapeHtml(p.observed_connection)}</td>
        <td style="text-align:right;"><span class="badge" style="${pinStatusBadgeStyle(p.status)}">${escapeHtml(p.status)}</span></td>
      </tr>`
          )
          .join("");

  const meterRowsHtml =
    multimeterChecks.length === 0
      ? `<tr><td colspan="5" class="empty-cell">No multimeter checks recorded.</td></tr>`
      : multimeterChecks
          .map((m, idx) => {
            const done = Boolean(checkedTests[idx]);
            return `
      <tr class="${done ? "row-done" : ""}">
        <td class="mono">${done ? "[X]" : "[ ]"}</td>
        <td><strong>${escapeHtml(m.check_name)}</strong></td>
        <td><span class="mode-tag mono">${escapeHtml(m.meter_mode)}</span></td>
        <td>${escapeHtml(m.probe_placement)}</td>
        <td><span class="expected-tag mono">${escapeHtml(m.expected_reading)}</span></td>
      </tr>`;
          })
          .join("");

  const absMaxHtml =
    absMaxWarnings.length > 0
      ? `
    <div class="danger-box">
      <div class="danger-title">Absolute Maximum Ratings &amp; Hazard Warnings</div>
      <ul>
        ${absMaxWarnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}
      </ul>
    </div>`
      : "";

  const followUpHtml =
    followUpPhotoRequests.length > 0
      ? `
    <section class="card">
      <h2>5. Recommended Follow-Up Photos</h2>
      <ul class="bullet-list">
        ${followUpPhotoRequests.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
      </ul>
    </section>`
      : "";

  const autoPrintScript = options?.autoPrint
    ? `<script>
        window.addEventListener("load", function () {
          setTimeout(function () {
            try { window.print(); } catch (e) {}
          }, 250);
        });
      </script>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CircuitMind AI Report — ${escapeHtml(componentName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px 48px;
      background: #FAF9F6;
      color: #1E293B;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .container {
      max-width: 920px;
      margin: 0 auto;
    }
    .toolbar {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-bottom: 16px;
    }
    .print-btn {
      appearance: none;
      border: 1px solid #4A58B8;
      background: #5B6AD0;
      color: #FFFFFF;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 8px 14px;
      border-radius: 10px;
      cursor: pointer;
    }
    .print-btn:hover { background: #4A58B8; }
    .report-header {
      background: #FFFFFF;
      border: 1px solid #E5E7EB;
      border-radius: 12px;
      padding: 22px 24px;
      margin-bottom: 18px;
    }
    .header-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px 16px;
      border-bottom: 1px solid #E5E7EB;
      padding-bottom: 12px;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #1E293B;
    }
    .meta-line {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      color: #64748B;
    }
    .meta-row {
      margin: 4px 0 0;
      color: #475569;
      font-size: 12.5px;
    }
    .meta-row strong { color: #1E293B; }
    .card {
      background: #FFFFFF;
      border: 1px solid #E5E7EB;
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .card-flow {
      background: #FFFFFF;
      border: 1px solid #E5E7EB;
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 18px;
    }
    h2 {
      margin: 0 0 14px;
      font-size: 15px;
      font-weight: 600;
      color: #1E293B;
      border-bottom: 1px solid #E5E7EB;
      padding-bottom: 8px;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .field-label {
      font-size: 11px;
      font-weight: 600;
      color: #64748B;
      margin-bottom: 4px;
    }
    .fix-label { color: #5B6AD0; }
    .summary-value {
      font-size: 14px;
      font-weight: 600;
      color: #1E293B;
    }
    .mono {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .mono-tag {
      display: inline-block;
      background: #F3E8FF;
      color: #6B21A8;
      border-radius: 6px;
      padding: 2px 8px;
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 600;
    }
    .mode-tag {
      display: inline-block;
      background: #E0F2FE;
      color: #075985;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
    }
    .expected-tag {
      display: inline-block;
      background: #DCFCE7;
      color: #166534;
      border: 1px solid #86EFAC;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11.5px;
      font-weight: 600;
    }
    .badge {
      display: inline-block;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.02em;
      white-space: nowrap;
    }
    .danger-box {
      margin-top: 16px;
      background: #FEE2E2;
      border: 1px solid #FCA5A5;
      border-radius: 10px;
      padding: 12px 14px;
      color: #991B1B;
      font-size: 12px;
    }
    .danger-title {
      font-weight: 700;
      margin-bottom: 6px;
    }
    .danger-box ul, .bullet-list {
      margin: 0;
      padding-left: 18px;
    }
    .danger-box li, .bullet-list li { margin-bottom: 4px; }
    .ok-box {
      background: #DCFCE7;
      border: 1px solid #86EFAC;
      border-radius: 10px;
      padding: 12px 14px;
      color: #166534;
      font-size: 12.5px;
    }
    .fault-card {
      background: #FAF9F6;
      border: 1px solid #E5E7EB;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .fault-card:last-child { margin-bottom: 0; }
    .fault-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      padding-bottom: 10px;
      margin-bottom: 10px;
      border-bottom: 1px solid #E5E7EB;
    }
    .fault-header h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 600;
      color: #1E293B;
    }
    .fault-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .fault-grid p {
      margin: 0;
      font-size: 12px;
      color: #1E293B;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th {
      text-align: left;
      font-size: 11px;
      font-weight: 600;
      color: #64748B;
      border-bottom: 1px solid #E5E7EB;
      padding: 8px 10px 8px 0;
    }
    td {
      padding: 10px 10px 10px 0;
      border-bottom: 1px solid #E5E7EB;
      vertical-align: top;
      color: #1E293B;
    }
    tr { break-inside: avoid; }
    tr:last-child td { border-bottom: none; }
    .row-done { opacity: 0.65; }
    .empty-cell { text-align: center; color: #64748B; padding: 18px 0; }
    @media (max-width: 680px) {
      .summary-grid, .fault-grid { grid-template-columns: 1fr; }
    }
    @page { margin: 14mm; }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .no-print { display: none !important; }
      .report-header, .card, .card-flow { border-color: #CBD5E1; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="toolbar no-print">
      <button type="button" class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </div>

    <header class="report-header">
      <div class="header-top">
        <h1>CircuitMind AI — Hardware Diagnostic Report</h1>
        <span class="meta-line">Generated ${escapeHtml(generatedLabel)}${modelUsed ? ` · Model: ${escapeHtml(modelUsed)}` : ""}</span>
      </div>
      <p class="meta-row"><strong>Reported Symptom:</strong> ${escapeHtml(problemDescription || "Not specified")}</p>
      ${
        datasheetNames.length > 0
          ? `<p class="meta-row"><strong>Datasheets:</strong> <span class="mono">${escapeHtml(datasheetNames.join(", "))}</span></p>`
          : ""
      }
    </header>

    <section class="card">
      <h2>1. Hardware Summary</h2>
      <div class="summary-grid">
        <div>
          <div class="field-label">Component Name</div>
          <div class="summary-value">${escapeHtml(componentName)}</div>
        </div>
        <div>
          <div class="field-label">Package Type</div>
          <div><span class="mono-tag">${escapeHtml(packageType)}</span></div>
        </div>
        <div>
          <div class="field-label">Operating Voltage Range</div>
          <div><span class="mode-tag mono">${escapeHtml(voltageRange)}</span></div>
        </div>
      </div>
      ${absMaxHtml}
    </section>

    <section class="card-flow">
      <h2>2. Severity-Ranked Faults (${faults.length})</h2>
      ${faultsHtml}
    </section>

    <section class="card-flow">
      <h2>3. Pinout &amp; Peripherals Verification (${pinoutChecks.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Component / Pin</th>
            <th>Expected Pinout &amp; Peripherals</th>
            <th>Observed Connection</th>
            <th style="text-align:right;padding-right:0;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${pinoutRowsHtml}
        </tbody>
      </table>
    </section>

    <section class="card-flow">
      <h2>4. Multimeter Verification Checklist (${multimeterChecks.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Done</th>
            <th>Check Name</th>
            <th>Meter Mode</th>
            <th>Probe Placement</th>
            <th>Expected Reading</th>
          </tr>
        </thead>
        <tbody>
          ${meterRowsHtml}
        </tbody>
      </table>
    </section>

    ${followUpHtml}
  </div>
  ${autoPrintScript}
</body>
</html>`;
}

export function buildMarkdownReport(ctx: ReportExportContext): string {
  const { report, modelUsed, problemDescription, datasheetNames, checkedTests } =
    ctx;
  const generatedLabel = (ctx.generatedAt || new Date()).toLocaleString();
  const {
    faults,
    pinoutChecks,
    multimeterChecks,
    followUpPhotoRequests,
    absMaxWarnings,
  } = getNormalizedSections(report);

  const lines: string[] = [
    "# CircuitMind AI — Hardware Diagnostic Report",
    "",
    `- **Generated:** ${generatedLabel}`,
    `- **Model:** ${modelUsed || "gemini-3.8-flash"}`,
    `- **Reported Symptom:** ${problemDescription || "Not specified"}`,
    `- **Datasheets:** ${datasheetNames.length > 0 ? datasheetNames.join(", ") : "None listed"}`,
    "",
    "## 1. Hardware Summary",
    "",
    `- **Component Name:** ${report.hardware_summary?.component_name || "Unknown Component"}`,
    `- **Package Type:** \`${report.hardware_summary?.package_type || "Unspecified"}\``,
    `- **Operating Voltage Range:** \`${report.hardware_summary?.operating_voltage_range || "See datasheet"}\``,
    "",
  ];

  if (absMaxWarnings.length > 0) {
    lines.push("### Absolute Maximum Ratings & Hazard Warnings", "");
    for (const warning of absMaxWarnings) {
      lines.push(`- ${warning}`);
    }
    lines.push("");
  }

  lines.push(`## 2. Severity-Ranked Faults (${faults.length})`, "");
  if (faults.length === 0) {
    lines.push("No explicit wiring faults were confirmed in the visible breadboard layout.", "");
  } else {
    faults.forEach((f, idx) => {
      lines.push(`### ${idx + 1}. [${f.severity}] ${f.title}`, "");
      lines.push(`- **Root Cause:** ${f.root_cause}`);
      lines.push(`- **Step-by-Step Fix:** ${f.fix_instruction.replace(/\r?\n/g, " ")}`);
      lines.push("");
    });
  }

  lines.push(`## 3. Pinout & Peripherals Verification (${pinoutChecks.length})`, "");
  if (pinoutChecks.length === 0) {
    lines.push("No pinout checks recorded.", "");
  } else {
    lines.push(
      "| Component / Pin | Expected Pinout & Peripherals | Observed Connection | Status |",
      "| --- | --- | --- | --- |"
    );
    for (const p of pinoutChecks) {
      lines.push(
        `| \`${escapeMarkdownCell(p.component)}\` | ${escapeMarkdownCell(p.expected_pinout)} | ${escapeMarkdownCell(p.observed_connection)} | **${escapeMarkdownCell(p.status)}** |`
      );
    }
    lines.push("");
  }

  lines.push(`## 4. Multimeter Verification Checklist (${multimeterChecks.length})`, "");
  if (multimeterChecks.length === 0) {
    lines.push("No multimeter checks recorded.", "");
  } else {
    lines.push(
      "| Done | Check Name | Meter Mode | Probe Placement | Expected Reading |",
      "| --- | --- | --- | --- | --- |"
    );
    multimeterChecks.forEach((m, idx) => {
      const mark = checkedTests[idx] ? "[x]" : "[ ]";
      lines.push(
        `| \`${mark}\` | ${escapeMarkdownCell(m.check_name)} | \`${escapeMarkdownCell(m.meter_mode)}\` | ${escapeMarkdownCell(m.probe_placement)} | \`${escapeMarkdownCell(m.expected_reading)}\` |`
      );
    });
    lines.push("");
  }

  if (followUpPhotoRequests.length > 0) {
    lines.push("## 5. Recommended Follow-Up Photos", "");
    for (const req of followUpPhotoRequests) {
      lines.push(`- ${req}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function triggerBlobDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openPrintableBlobTab(htmlContent: string): boolean {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  let openedWindow: Window | null = null;
  try {
    openedWindow = window.open(url, "_blank");
  } catch {
    openedWindow = null;
  }

  if (!openedWindow || openedWindow.closed || typeof openedWindow.closed === "undefined") {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return false;
  }

  try {
    openedWindow.focus();
  } catch {
    // Ignore cross-origin/iframe focus restrictions
  }

  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
