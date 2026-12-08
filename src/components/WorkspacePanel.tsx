import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Gauge,
  MessageSquare,
  PanelLeftOpen,
  Printer,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import type {
  AnalysisStage,
  ChatTurn,
  DiagnosticsReport,
  FaultSeverity,
  PinoutStatus,
  WorkspaceTab,
} from "../types/diagnostics";
import {
  buildMarkdownReport,
  buildPrintableHtmlReport,
  buildReportFilename,
  openPrintableBlobTab,
  triggerBlobDownload,
} from "../utils/reportExport";
import { FollowUpChat } from "./FollowUpChat";
import { PinStatusBadge, SeverityBadge } from "./StatusBadge";

interface WorkspacePanelProps {
  isSidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  report: DiagnosticsReport | null;
  modelUsed: string | null;
  isLoading: boolean;
  analysisStage: AnalysisStage;
  errorMessage: string | null;
  onDismissError: () => void;
  datasheetsCount: number;
  hasBreadboardImage: boolean;
  hasProblemDescription: boolean;
  hasCachedDatasheets: boolean;
  checkedTests: Record<number, boolean>;
  onToggleTest: (index: number) => void;
  onResetTests: () => void;
  chatTurns: ChatTurn[];
  isChatSending: boolean;
  chatError: string | null;
  onSendFollowUp: (
    text: string,
    followUpImage?: { mimeType: string; base64: string; previewUrl: string }
  ) => Promise<void>;
  onOpenZoom: (src: string, filename: string) => void;
  problemDescription: string;
  datasheetNames: string[];
}

const SEVERITY_ORDER: Record<FaultSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

interface ExportToastState {
  kind: "success" | "warning";
  message: string;
  offerHtmlDownload?: boolean;
}

export function WorkspacePanel({
  isSidebarCollapsed,
  onExpandSidebar,
  activeTab,
  onTabChange,
  report,
  modelUsed,
  isLoading,
  analysisStage,
  errorMessage,
  onDismissError,
  datasheetsCount,
  hasBreadboardImage,
  hasProblemDescription,
  hasCachedDatasheets,
  checkedTests,
  onToggleTest,
  onResetTests,
  chatTurns,
  isChatSending,
  chatError,
  onSendFollowUp,
  onOpenZoom,
  problemDescription,
  datasheetNames,
}: WorkspacePanelProps) {
  const [pinFilter, setPinFilter] = useState<"ALL" | PinoutStatus>("ALL");
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [exportToast, setExportToast] = useState<ExportToastState | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isExportMenuOpen]);

  useEffect(() => {
    if (!exportToast || exportToast.kind !== "success") return;
    const timer = window.setTimeout(() => setExportToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [exportToast]);

  const handleDownloadHtml = () => {
    if (!report) return;
    setIsExportMenuOpen(false);
    const html = buildPrintableHtmlReport(
      {
        report,
        modelUsed,
        problemDescription,
        datasheetNames,
        checkedTests,
      },
      { autoPrint: false }
    );
    const filename = buildReportFilename(
      report.hardware_summary?.component_name,
      "html"
    );
    triggerBlobDownload(html, filename, "text/html;charset=utf-8");
    setExportToast({
      kind: "success",
      message: `Downloaded printable HTML report (${filename}).`,
    });
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    setIsExportMenuOpen(false);
    const markdown = buildMarkdownReport({
      report,
      modelUsed,
      problemDescription,
      datasheetNames,
      checkedTests,
    });
    const filename = buildReportFilename(
      report.hardware_summary?.component_name,
      "md"
    );
    triggerBlobDownload(markdown, filename, "text/markdown;charset=utf-8");
    setExportToast({
      kind: "success",
      message: `Downloaded Markdown report (${filename}).`,
    });
  };

  const handlePrintInNewTab = () => {
    if (!report) return;
    setIsExportMenuOpen(false);
    const html = buildPrintableHtmlReport(
      {
        report,
        modelUsed,
        problemDescription,
        datasheetNames,
        checkedTests,
      },
      { autoPrint: true }
    );
    const opened = openPrintableBlobTab(html);
    if (!opened) {
      setExportToast({
        kind: "warning",
        message:
          "Popups were blocked in your browser or preview frame. Download the self-contained HTML report to print or save as PDF locally.",
        offerHtmlDownload: true,
      });
    } else {
      setExportToast({
        kind: "success",
        message: "Opened printable report in a new browser tab.",
      });
    }
  };

  const sortedFaults = useMemo(() => {
    if (!report || !Array.isArray(report.faults)) return [];
    return [...report.faults].sort(
      (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
    );
  }, [report]);

  const faultCounts = useMemo(() => {
    const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const f of sortedFaults) {
      if (f.severity in counts) {
        counts[f.severity] += 1;
      }
    }
    return counts;
  }, [sortedFaults]);

  const pinoutChecks = useMemo(
    () => (report && Array.isArray(report.pinout_checks) ? report.pinout_checks : []),
    [report]
  );

  const multimeterChecks = useMemo(
    () =>
      report && Array.isArray(report.multimeter_checks)
        ? report.multimeter_checks
        : [],
    [report]
  );

  const followUpPhotoRequests = useMemo(
    () =>
      report && Array.isArray(report.follow_up_photo_requests)
        ? report.follow_up_photo_requests
        : [],
    [report]
  );

  const unclearPinCount = useMemo(() => {
    return pinoutChecks.filter((p) => p.status === "UNCLEAR").length;
  }, [pinoutChecks]);

  const filteredPinouts = useMemo(() => {
    if (pinFilter === "ALL") return pinoutChecks;
    return pinoutChecks.filter((p) => p.status === pinFilter);
  }, [pinoutChecks, pinFilter]);

  const completedChecks = useMemo(() => {
    return multimeterChecks.filter((_, idx) => checkedTests[idx]).length;
  }, [multimeterChecks, checkedTests]);

  const showFollowUpPhotoBanner =
    Boolean(report) &&
    (followUpPhotoRequests.length > 0 || unclearPinCount > 0);

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-[#FAF9F6] lg:h-full lg:overflow-hidden">
      {/* Top Action Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          {isSidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandSidebar}
              aria-label="Expand history sidebar"
              title="Expand history sidebar"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] text-[#475569] transition-colors hover:border-[#CBD5E1] hover:text-[#1E293B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {report ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BAE6FD] bg-[#E0F2FE] px-2.5 py-1 text-xs font-semibold text-[#075985] whitespace-nowrap shrink-0">
                <Cpu className="h-3.5 w-3.5 text-[#075985]" aria-hidden="true" />
                {report.hardware_summary.component_name || "Analyzed Circuit"}
              </span>
              {modelUsed && (
                <span
                  title={
                    modelUsed !== "gemini-3.8-flash"
                      ? "Answered by fallback model after primary model failed or timed out"
                      : "Answered by primary diagnostic model"
                  }
                  className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                    modelUsed !== "gemini-3.8-flash"
                      ? "border border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]"
                      : "bg-[#F3E8FF] text-[#6B21A8]"
                  }`}
                >
                  {modelUsed !== "gemini-3.8-flash"
                    ? `Fallback: ${modelUsed}`
                    : modelUsed}
                </span>
              )}
              <span className="hidden truncate text-xs text-[#64748B] sm:inline">
                {report.hardware_summary.package_type} ·{" "}
                <span className="font-mono">
                  {report.hardware_summary.operating_voltage_range}
                </span>
              </span>
            </div>
          ) : (
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-[#1E293B]">
                Hardware Diagnostics Workspace
              </h1>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsExportMenuOpen((prev) => !prev)}
              disabled={!report || isLoading}
              aria-haspopup="menu"
              aria-expanded={isExportMenuOpen}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-[#CBD5E1] hover:bg-[#FAF9F6] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            >
              <Download className="h-3.5 w-3.5 text-[#5B6AD0]" aria-hidden="true" />
              <span>Export / Print Report</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                  isExportMenuOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            {isExportMenuOpen && report && (
              <div
                role="menu"
                aria-label="Export report options"
                className="absolute right-0 z-30 mt-2 w-72 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white p-1.5 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleDownloadHtml}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[#FAF9F6] focus-visible:bg-[#EEF2FF] focus-visible:outline-none"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#075985]">
                    <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1E293B]">
                      Download Printable Report (.html)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Self-contained styled light-mode report
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleDownloadMarkdown}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[#FAF9F6] focus-visible:bg-[#EEF2FF] focus-visible:outline-none"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#6B21A8]">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1E293B]">
                      Download Markdown (.md)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Structured Markdown for notes &amp; docs
                    </p>
                  </div>
                </button>

                <div className="my-1 border-t border-[#E5E7EB]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handlePrintInNewTab}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[#FAF9F6] focus-visible:bg-[#EEF2FF] focus-visible:outline-none"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#5B6AD0]">
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-xs font-semibold text-[#1E293B]">
                      <span>Print / Save as PDF</span>
                      <ExternalLink className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      Opens report in a new tab to print
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onTabChange("follow-up")}
            disabled={!report || isLoading}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              activeTab === "follow-up" && report
                ? "border-[#C7D2FE] bg-[#EEF2FF] text-[#4A58B8]"
                : "border-[#E5E7EB] bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-[#CBD5E1] hover:bg-[#FAF9F6]"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#5B6AD0]" aria-hidden="true" />
            <span>Follow-Up Chat</span>
            {chatTurns.length > 0 && (
              <span className="font-mono text-[11px] text-[#5B6AD0] tabular-nums">
                ({chatTurns.length})
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Workspace Tabs */}
      {report && !isLoading && (
        <nav
          aria-label="Report sections"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E5E7EB] bg-[#FAF9F6] px-5 py-2.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => onTabChange("diagnosis")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              activeTab === "diagnosis"
                ? "border border-[#E5E7EB] bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                : "border border-transparent text-[#64748B] hover:bg-white/70 hover:text-[#1E293B]"
            }`}
          >
            <span>Diagnosis &amp; Faults</span>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {sortedFaults.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("pinout")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              activeTab === "pinout"
                ? "border border-[#E5E7EB] bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                : "border border-transparent text-[#64748B] hover:bg-white/70 hover:text-[#1E293B]"
            }`}
          >
            <span>Pinout &amp; Peripherals</span>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {pinoutChecks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("multimeter")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              activeTab === "multimeter"
                ? "border border-[#E5E7EB] bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                : "border border-transparent text-[#64748B] hover:bg-white/70 hover:text-[#1E293B]"
            }`}
          >
            <span>Multimeter Checks</span>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {completedChecks}/{multimeterChecks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("follow-up")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              activeTab === "follow-up"
                ? "border border-[#E5E7EB] bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                : "border border-transparent text-[#64748B] hover:bg-white/70 hover:text-[#1E293B]"
            }`}
          >
            <span>Follow-Up Chat</span>
            {chatTurns.length > 0 && (
              <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                {chatTurns.length}
              </span>
            )}
          </button>
        </nav>
      )}

      {/* Main Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        {errorMessage && !isLoading && (
          <div
            role="alert"
            className="mx-auto mb-6 flex max-w-4xl items-start justify-between gap-3 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-sm text-[#991B1B]"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#991B1B]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-[#991B1B]">
                  Circuit Analysis Error
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#991B1B] break-words">
                  {errorMessage}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error banner"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#991B1B] transition-colors hover:bg-[#FCA5A5]/30 focus-visible:outline-2 focus-visible:outline-[#991B1B]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {isLoading ? (
          <div
            aria-live="polite"
            aria-busy="true"
            className="mx-auto max-w-4xl space-y-6"
          >
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <p className="text-base font-semibold text-[#1E293B]">
                {analysisStage === "preparing"
                  ? "Preparing files..."
                  : analysisStage === "formatting"
                    ? "Formatting report..."
                    : "Analyzing datasheet & wiring..."}
              </p>
              <p className="mt-1.5 text-xs text-[#64748B]">
                Extracting voltage limits, peripheral pinouts (PWM/ADC/UART/SPI/I2C), IC orientation, and multimeter probe checks.
              </p>
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                <div
                  className={`h-full rounded-full bg-[#5B6AD0] transition-all duration-300 ${
                    analysisStage === "preparing"
                      ? "w-1/3"
                      : analysisStage === "formatting"
                        ? "w-[95%]"
                        : "w-2/3 animate-pulse"
                  }`}
                />
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="h-5 w-48 animate-pulse rounded-lg bg-[#F1F5F9]" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="h-16 animate-pulse rounded-xl bg-[#FAF9F6]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#FAF9F6]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#FAF9F6]" />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="h-5 w-40 animate-pulse rounded-lg bg-[#F1F5F9]" />
              <div className="h-24 animate-pulse rounded-xl bg-[#FAF9F6]" />
              <div className="h-24 animate-pulse rounded-xl bg-[#FAF9F6]" />
            </div>
          </div>
        ) : !report ? (
          /* Empty State */
          <div className="mx-auto max-w-3xl">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="text-xl font-semibold tracking-tight text-[#1E293B] sm:text-2xl">
                Multimodal Datasheet &amp; Breadboard Troubleshooter
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#64748B]">
                Upload one or more component or MCU datasheet PDFs alongside your breadboard photograph. CircuitMind AI extracts electrical ratings and peripheral pinouts, inspects physical wiring, ranks faults by severity, and outputs exact multimeter checks.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#E5E7EB] pt-6 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E293B]">
                      Datasheets
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        datasheetsCount > 0
                          ? "border-[#86EFAC] bg-[#DCFCE7] text-[#166534]"
                          : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {datasheetsCount > 0 ? `${datasheetsCount} READY` : "REQUIRED"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#64748B]">
                    Supports multi-PDF MCU + sensor/driver sets.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E293B]">
                      Breadboard Photo
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        hasBreadboardImage
                          ? "border-[#86EFAC] bg-[#DCFCE7] text-[#166534]"
                          : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {hasBreadboardImage ? "READY" : "REQUIRED"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#64748B]">
                    Checks IC notch, LED polarity, and jumper paths.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E293B]">
                      Symptom Notes
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        hasProblemDescription
                          ? "border-[#86EFAC] bg-[#DCFCE7] text-[#166534]"
                          : "border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      {hasProblemDescription ? "READY" : "REQUIRED"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#64748B]">
                    Prioritizes root causes and meter test points.
                  </p>
                </div>
              </div>

              <div className="mt-6 border-t border-[#E5E7EB] pt-6">
                <h3 className="text-xs font-semibold text-[#64748B]">
                  Workspace Tabs Generated After Analysis
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="text-xs leading-relaxed text-[#64748B]">
                    <strong className="font-semibold text-[#1E293B]">
                      1. Diagnosis &amp; Faults:
                    </strong>{" "}
                    Hardware summary, Absolute Maximum Rating warnings, and severity-ranked fixes.
                  </div>
                  <div className="text-xs leading-relaxed text-[#64748B]">
                    <strong className="font-semibold text-[#1E293B]">
                      2. Pinout &amp; Peripherals:
                    </strong>{" "}
                    Expected PWM/ADC/UART/SPI/I2C pinouts compared against observed connections.
                  </div>
                  <div className="text-xs leading-relaxed text-[#64748B]">
                    <strong className="font-semibold text-[#1E293B]">
                      3. Multimeter Checks:
                    </strong>{" "}
                    Step-by-step probe verification checklist with expected readings.
                  </div>
                  <div className="text-xs leading-relaxed text-[#64748B]">
                    <strong className="font-semibold text-[#1E293B]">
                      4. Follow-Up Chat:
                    </strong>{" "}
                    Multi-turn debugging with second-angle photo attachments.
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === "diagnosis" ? (
          /* Tab 1: Diagnosis & Faults */
          <div className="mx-auto max-w-4xl space-y-6">
            <section
              aria-labelledby="summary-heading"
              className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="summary-heading"
                  className="flex items-center gap-2 text-base font-semibold text-[#1E293B]"
                >
                  <Cpu className="h-4 w-4 text-[#5B6AD0]" aria-hidden="true" />
                  Hardware Summary
                </h2>
                <div className="flex items-center gap-2 text-xs text-[#64748B] tabular-nums">
                  <span>{sortedFaults.length} faults</span>
                  <span aria-hidden="true">·</span>
                  <span>{pinoutChecks.length} pins checked</span>
                  <span aria-hidden="true">·</span>
                  <span>{multimeterChecks.length} meter tests</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-5 border-t border-[#E5E7EB] pt-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">
                    Component Name
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-[#1E293B]">
                    {report.hardware_summary?.component_name || "Unknown Component"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#64748B]">Package Type</p>
                  <p className="mt-1.5 inline-block rounded-md bg-[#F3E8FF] px-2.5 py-0.5 font-mono text-xs font-medium text-[#6B21A8]">
                    {report.hardware_summary?.package_type || "Unspecified"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#64748B]">
                    Operating Voltage Range
                  </p>
                  <p className="mt-1.5 inline-block rounded-md bg-[#E0F2FE] px-2.5 py-0.5 font-mono text-xs font-medium text-[#075985] tabular-nums">
                    {report.hardware_summary?.operating_voltage_range ||
                      "See datasheet"}
                  </p>
                </div>
              </div>

              {(report.hardware_summary?.absolute_max_warnings?.length ?? 0) > 0 && (
                <div className="mt-5 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#991B1B]">
                    <ShieldAlert
                      className="h-4 w-4 shrink-0 text-[#991B1B]"
                      aria-hidden="true"
                    />
                    <span>Absolute Maximum Ratings &amp; Hazard Warnings</span>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#991B1B]">
                    {(report.hardware_summary?.absolute_max_warnings ?? []).map(
                      (warning, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-0.5" aria-hidden="true">
                            •
                          </span>
                          <span>{warning}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>
              )}
            </section>

            {/* Ranked Faults */}
            <section
              aria-labelledby="faults-heading"
              className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="faults-heading"
                  className="flex items-center gap-2 text-base font-semibold text-[#1E293B]"
                >
                  <AlertTriangle
                    className="h-4 w-4 text-[#5B6AD0]"
                    aria-hidden="true"
                  />
                  Severity-Ranked Faults
                </h2>
                <div className="flex items-center gap-2 text-xs text-[#64748B] tabular-nums">
                  <span>{faultCounts.CRITICAL} Critical</span>
                  <span aria-hidden="true">·</span>
                  <span>{faultCounts.HIGH} High</span>
                  <span aria-hidden="true">·</span>
                  <span>{faultCounts.MEDIUM} Medium</span>
                  <span aria-hidden="true">·</span>
                  <span>{faultCounts.LOW} Low</span>
                </div>
              </div>

              {sortedFaults.length === 0 ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#86EFAC] bg-[#DCFCE7] p-4 text-xs text-[#166534]">
                  <CheckCircle2
                    className="h-4.5 w-4.5 shrink-0 text-[#166534]"
                    aria-hidden="true"
                  />
                  <span>
                    No explicit wiring faults were confirmed in the visible breadboard layout. Inspect the Pinout &amp; Peripherals tab or run Multimeter Checks.
                  </span>
                </div>
              ) : (
                <div className="mt-4 space-y-4 border-t border-[#E5E7EB] pt-5">
                  {sortedFaults.map((fault, idx) => (
                    <article
                      key={`${fault.title}-${idx}`}
                      className="rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-5"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <SeverityBadge severity={fault.severity} />
                        <h3 className="text-sm font-semibold text-[#1E293B]">
                          {fault.title}
                        </h3>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-5 border-t border-[#E5E7EB] pt-4 md:grid-cols-2">
                        <div>
                          <p className="text-xs font-semibold text-[#64748B]">
                            Root Cause
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#1E293B]">
                            {fault.root_cause}
                          </p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#5B6AD0]">
                            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                            Step-by-Step Fix
                          </p>
                          <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-[#1E293B]">
                            {fault.fix_instruction}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : activeTab === "pinout" ? (
          /* Tab 2: Pinout & Peripherals */
          <div className="mx-auto max-w-5xl">
            <section
              aria-labelledby="pinout-heading"
              className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="pinout-heading"
                    className="text-base font-semibold text-[#1E293B]"
                  >
                    Pinout &amp; Peripherals Verification
                  </h2>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Compares expected pinout &amp; PWM/ADC/UART/SPI/I2C capabilities from the datasheet against observed breadboard connections.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Filter pinout status"
                  className="flex items-center gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] p-1"
                >
                  {(["ALL", "FAULT", "UNCLEAR", "OK"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setPinFilter(status)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
                        pinFilter === status
                          ? "bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                          : "text-[#64748B] hover:text-[#1E293B]"
                      }`}
                    >
                      {status === "ALL" ? "All" : status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 overflow-x-auto border-t border-[#E5E7EB] pt-2">
                {filteredPinouts.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#64748B]">
                    No pinout rows match the selected filter ({pinFilter}).
                  </p>
                ) : (
                  <table className="w-full min-w-[660px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-xs font-semibold text-[#64748B]">
                        <th className="py-3 pr-4">Component / Pin</th>
                        <th className="py-3 pr-4">
                          Expected Pinout &amp; Peripherals
                        </th>
                        <th className="py-3 pr-4">
                          Observed Breadboard Connection
                        </th>
                        <th className="py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {filteredPinouts.map((row, idx) => (
                        <tr
                          key={`${row.component}-${idx}`}
                          className="align-top transition-colors hover:bg-[#FAF9F6]"
                        >
                          <td className="py-3.5 pr-4">
                            <span className="inline-block rounded-md bg-[#F3E8FF] px-2 py-0.5 font-mono text-xs font-semibold text-[#6B21A8]">
                              {row.component}
                            </span>
                          </td>
                          <td className="py-3.5 pr-4 text-xs leading-relaxed text-[#1E293B]">
                            {row.expected_pinout}
                          </td>
                          <td className="py-3.5 pr-4 text-xs leading-relaxed text-[#475569]">
                            {row.observed_connection}
                          </td>
                          <td className="py-3.5 text-right">
                            <PinStatusBadge status={row.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          </div>
        ) : activeTab === "multimeter" ? (
          /* Tab 3: Multimeter Checks */
          <div className="mx-auto max-w-4xl space-y-6">
            {showFollowUpPhotoBanner && (
              <section
                aria-label="Follow-Up Photo Requests"
                className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Camera
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#92400E]"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="text-sm font-semibold text-[#92400E]">
                        Follow-Up Photo Requested
                        {unclearPinCount > 0 && (
                          <span className="ml-2 font-mono text-xs font-medium text-[#92400E] tabular-nums">
                            ({unclearPinCount} UNCLEAR{" "}
                            {unclearPinCount === 1 ? "pin" : "pins"})
                          </span>
                        )}
                      </h3>
                      {followUpPhotoRequests.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-[#92400E]">
                          {followUpPhotoRequests.map((req, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span aria-hidden="true">•</span>
                              <span>{req}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-xs text-[#92400E]">
                          One or more breadboard connections were obscured. Upload a closer angle in Follow-Up Chat to confirm them.
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTabChange("follow-up")}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#FDBA74] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#92400E] transition-colors hover:bg-[#FAF9F6] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#92400E]"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Attach Second Angle
                  </button>
                </div>
              </section>
            )}

            <section
              aria-labelledby="multimeter-heading"
              className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="multimeter-heading"
                    className="flex items-center gap-2 text-base font-semibold text-[#1E293B]"
                  >
                    <Gauge
                      className="h-4 w-4 text-[#5B6AD0]"
                      aria-hidden="true"
                    />
                    Multimeter Verification Checklist
                  </h2>
                  <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                    <span className="font-mono font-medium text-[#1E293B]">
                      {completedChecks}
                    </span>{" "}
                    of{" "}
                    <span className="font-mono font-medium text-[#1E293B]">
                      {multimeterChecks.length}
                    </span>{" "}
                    tests verified
                  </p>
                </div>

                {completedChecks > 0 && (
                  <button
                    type="button"
                    onClick={onResetTests}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F3F2EE] hover:text-[#1E293B] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Checks
                  </button>
                )}
              </div>

              <div className="mt-5 divide-y divide-[#E5E7EB] border-t border-[#E5E7EB]">
                {multimeterChecks.map((check, idx) => {
                  const isChecked = Boolean(checkedTests[idx]);
                  return (
                    <label
                      key={`${check.check_name}-${idx}`}
                      className={`flex cursor-pointer items-start gap-4 py-4 transition-colors ${
                        isChecked ? "opacity-60" : "hover:bg-[#FAF9F6]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleTest(idx)}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-[#CBD5E1] bg-white accent-[#5B6AD0] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                      />
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 md:grid-cols-4">
                        <div className="md:col-span-1">
                          <p
                            className={`text-xs font-semibold ${
                              isChecked
                                ? "line-through text-[#64748B]"
                                : "text-[#1E293B]"
                            }`}
                          >
                            {check.check_name}
                          </p>
                          <p className="mt-1.5 inline-block rounded-md bg-[#E0F2FE] px-2 py-0.5 font-mono text-[11px] font-medium text-[#075985]">
                            {check.meter_mode}
                          </p>
                        </div>
                        <div className="md:col-span-2">
                          <p className="text-[11px] font-medium text-[#64748B]">
                            Probe Placement
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#1E293B]">
                            {check.probe_placement}
                          </p>
                        </div>
                        <div className="md:col-span-1">
                          <p className="text-[11px] font-medium text-[#64748B]">
                            Expected Reading
                          </p>
                          <p className="mt-1 inline-block rounded-md border border-[#86EFAC] bg-[#DCFCE7] px-2 py-0.5 font-mono text-xs font-medium text-[#166534] tabular-nums">
                            {check.expected_reading}
                          </p>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          /* Tab 4: Follow-Up Chat */
          <div className="mx-auto h-full max-w-4xl">
            <FollowUpChat
              turns={chatTurns}
              isSending={isChatSending}
              errorMessage={chatError}
              followUpSuggestions={followUpPhotoRequests}
              hasCachedDatasheets={hasCachedDatasheets}
              onSendMessage={onSendFollowUp}
              onOpenZoom={onOpenZoom}
            />
          </div>
        )}
      </div>

      {/* Non-blocking Export / Popup-Blocked Toast */}
      {exportToast && (
        <div
          role={exportToast.kind === "warning" ? "alert" : "status"}
          className={`fixed right-5 bottom-5 z-50 flex max-w-md items-start gap-3 rounded-xl border p-3.5 shadow-lg ${
            exportToast.kind === "warning"
              ? "border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]"
              : "border-[#86EFAC] bg-[#DCFCE7] text-[#166534]"
          }`}
        >
          {exportToast.kind === "warning" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1 text-xs leading-relaxed">
            <p className="font-medium">{exportToast.message}</p>
            {exportToast.offerHtmlDownload && (
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#FDBA74] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9A3412] transition-colors hover:bg-[#FAF9F6] focus-visible:outline-2 focus-visible:outline-[#9A3412]"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                Download Printable Report (.html)
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setExportToast(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </main>
  );
}
