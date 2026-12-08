import { useEffect, useState } from "react";
import { HistorySidebar } from "./components/HistorySidebar";
import { ImageLightboxModal } from "./components/ImageLightboxModal";
import { InputPanel } from "./components/InputPanel";
import { PrintReportView } from "./components/PrintReportView";
import { WorkspacePanel } from "./components/WorkspacePanel";
import type {
  AnalysisStage,
  ChatTurn,
  DiagnosticsReport,
  SavedSession,
  UploadedFilePayload,
  UploadedImagePayload,
  WorkspaceTab,
} from "./types/diagnostics";
import {
  createImageThumbnail,
  deleteSessionAssets,
  loadSavedSessions,
  loadSessionAssets,
  persistSavedSessions,
  saveSessionAssets,
} from "./utils/sessionStorage";

export default function App() {
  const [sessions, setSessions] = useState<SavedSession[]>(() =>
    loadSavedSessions()
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [datasheets, setDatasheets] = useState<UploadedFilePayload[]>([]);
  const [breadboardImage, setBreadboardImage] =
    useState<UploadedImagePayload | null>(null);
  const [secondaryBreadboardImage, setSecondaryBreadboardImage] =
    useState<UploadedImagePayload | null>(null);
  const [problemDescription, setProblemDescription] = useState("");

  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [reportModelUsed, setReportModelUsed] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("diagnosis");
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<AnalysisStage>(null);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);

  const [checkedTests, setCheckedTests] = useState<Record<number, boolean>>({});
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [zoomModal, setZoomModal] = useState<{
    src: string;
    filename: string;
  } | null>(null);

  useEffect(() => {
    persistSavedSessions(sessions);
  }, [sessions]);

  const handleNewSession = () => {
    setActiveSessionId(null);
    setDatasheets([]);
    setBreadboardImage(null);
    setSecondaryBreadboardImage(null);
    setProblemDescription("");
    setReport(null);
    setReportModelUsed(null);
    setActiveTab("diagnosis");
    setDiagnosticError(null);
    setCheckedTests({});
    setChatTurns([]);
    setChatError(null);
  };

  const handleSelectSession = async (session: SavedSession) => {
    setActiveSessionId(session.id);
    setProblemDescription(session.problemDescription);
    setReport(normalizeClientReport(session.report));
    setReportModelUsed(session.modelUsed ?? null);
    setCheckedTests(session.checkedTests || {});
    setChatTurns(
      session.chatTurns.map((t) => ({
        id: t.id,
        role: t.role,
        text: t.text,
        modelUsed: t.modelUsed,
        imagePreviewUrl: t.imagePreviewUrl,
        timestamp: t.timestamp,
      }))
    );
    setDiagnosticError(null);
    setChatError(null);
    setActiveTab("diagnosis");

    const assets = await loadSessionAssets(session.id);
    if (assets) {
      setDatasheets(assets.datasheets || []);
      setBreadboardImage(assets.breadboardImage || null);
      setSecondaryBreadboardImage(assets.secondaryBreadboardImage || null);
    } else {
      setDatasheets([]);
      if (session.breadboardThumbnail) {
        setBreadboardImage({
          id: `thumb-${session.id}`,
          name: session.breadboardImageName || "breadboard.jpg",
          size: 0,
          mimeType: "image/jpeg",
          base64: session.breadboardThumbnail.split(",")[1] || "",
          previewUrl: session.breadboardThumbnail,
        });
      } else {
        setBreadboardImage(null);
      }
      if (session.secondaryBreadboardThumbnail) {
        setSecondaryBreadboardImage({
          id: `thumb-second-${session.id}`,
          name: session.secondaryBreadboardImageName || "breadboard-angle-2.jpg",
          size: 0,
          mimeType: "image/jpeg",
          base64: session.secondaryBreadboardThumbnail.split(",")[1] || "",
          previewUrl: session.secondaryBreadboardThumbnail,
        });
      } else {
        setSecondaryBreadboardImage(null);
      }
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    void deleteSessionAssets(sessionId);
    if (activeSessionId === sessionId) {
      handleNewSession();
    }
  };

  const updateSessionRecord = (
    sessionId: string,
    updater: (existing: SavedSession) => SavedSession
  ) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? updater(s) : s))
    );
  };

  const normalizeClientReport = (raw: DiagnosticsReport): DiagnosticsReport => ({
    hardware_summary: {
      component_name: raw?.hardware_summary?.component_name || "Unknown Component",
      package_type: raw?.hardware_summary?.package_type || "Unspecified",
      operating_voltage_range:
        raw?.hardware_summary?.operating_voltage_range || "See datasheet",
      absolute_max_warnings: Array.isArray(
        raw?.hardware_summary?.absolute_max_warnings
      )
        ? raw.hardware_summary.absolute_max_warnings
        : [],
    },
    pinout_checks: Array.isArray(raw?.pinout_checks) ? raw.pinout_checks : [],
    faults: Array.isArray(raw?.faults) ? raw.faults : [],
    multimeter_checks: Array.isArray(raw?.multimeter_checks)
      ? raw.multimeter_checks
      : [],
    follow_up_photo_requests: Array.isArray(raw?.follow_up_photo_requests)
      ? raw.follow_up_photo_requests
      : [],
  });

  async function fetchJsonWithTransientRetry<T>(
    url: string,
    init: RequestInit,
    maxTransientRetries = 3
  ): Promise<{ ok: boolean; status: number; statusText: string; data: T | null; rawBody: string }> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
      if (init.signal?.aborted) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }
      try {
        const response = await fetch(url, init);
        const rawBody = await response.text();
        const trimmed = rawBody.trim();
        const isHtml =
          trimmed.startsWith("<!doctype") ||
          trimmed.startsWith("<!DOCTYPE") ||
          trimmed.startsWith("<html");
        const isStartingServer = isHtml && trimmed.includes("Starting Server");

        if (isStartingServer && attempt < maxTransientRetries) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }

        if (isHtml) {
          const snippet = rawBody.replace(/\s+/g, " ").slice(0, 260);
          throw new Error(
            isStartingServer
              ? `Backend server is still starting up (HTTP ${response.status}). Please retry in a few seconds. Snippet: ${snippet}`
              : `Server returned HTML instead of JSON (HTTP ${response.status}). Snippet: ${snippet}`
          );
        }

        let data: T | null = null;
        try {
          data = rawBody ? (JSON.parse(rawBody) as T) : null;
        } catch (parseErr) {
          const parseMsg =
            parseErr instanceof Error ? parseErr.message : String(parseErr);
          const snippet = rawBody.replace(/\s+/g, " ").slice(0, 260) || "<empty body>";
          console.error(
            `[CircuitMind AI] ${url} JSON.parse failed (HTTP ${response.status}):`,
            parseErr,
            "Raw snippet:",
            snippet
          );
          throw new Error(
            `Failed to parse server JSON (HTTP ${response.status}): ${parseMsg}. Response snippet: ${snippet}`
          );
        }

        return {
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          data,
          rawBody,
        };
      } catch (err) {
        lastErr = err;
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        const isNetworkFetchError =
          err instanceof TypeError && err.message.includes("Failed to fetch");
        if (isNetworkFetchError && attempt < maxTransientRetries) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  const handleAnalyzeCircuit = async () => {
    if (datasheets.length === 0) {
      setDiagnosticError("Please upload at least one component datasheet PDF.");
      return;
    }
    if (!breadboardImage) {
      setDiagnosticError("Please upload a breadboard photograph.");
      return;
    }
    if (!problemDescription.trim()) {
      setDiagnosticError("Please describe the observed symptom first.");
      return;
    }

    setDiagnosticError(null);
    setChatError(null);
    setIsDiagnosing(true);
    setAnalysisStage("preparing");

    const fetchController = new AbortController();
    const timeoutId = window.setTimeout(() => fetchController.abort(), 120000);

    try {
      const payload = JSON.stringify({
        datasheets: datasheets.map((d) => ({
          name: d.name,
          mimeType: d.mimeType,
          base64: d.base64,
        })),
        breadboardImage: {
          name: breadboardImage.name,
          mimeType: breadboardImage.mimeType,
          base64: breadboardImage.base64,
        },
        secondaryBreadboardImage: secondaryBreadboardImage
          ? {
              name: secondaryBreadboardImage.name,
              mimeType: secondaryBreadboardImage.mimeType,
              base64: secondaryBreadboardImage.base64,
            }
          : undefined,
        problemDescription: problemDescription.trim(),
      });

      await new Promise((resolve) => setTimeout(resolve, 140));
      setAnalysisStage("analyzing");

      interface DiagnoseStartResponse {
        jobId?: string;
        activeModel?: string;
        error?: string;
      }

      const startRes = await fetchJsonWithTransientRetry<DiagnoseStartResponse>(
        "/api/diagnose/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          signal: fetchController.signal,
        },
        3
      );

      if (!startRes.ok || !startRes.data?.jobId) {
        const snippet = startRes.rawBody.replace(/\s+/g, " ").slice(0, 260);
        throw new Error(
          startRes.data?.error ||
            `Failed to start circuit analysis (HTTP ${startRes.status})${snippet ? `: ${snippet}` : ""}`
        );
      }

      interface DiagnoseStatusResponse {
        status?: "running" | "done" | "error";
        activeModel?: string;
        report?: DiagnosticsReport;
        modelUsed?: string;
        error?: string;
      }

      const jobId = startRes.data.jobId;
      let finalReport: DiagnosticsReport | null = null;
      let usedModel = startRes.data.activeModel || "gemini-3.8-flash";
      let consecutivePollFailures = 0;

      while (!fetchController.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (fetchController.signal.aborted) {
          throw new DOMException("The operation was aborted.", "AbortError");
        }

        try {
          const pollRes =
            await fetchJsonWithTransientRetry<DiagnoseStatusResponse>(
              `/api/diagnose/status/${encodeURIComponent(jobId)}`,
              { method: "GET", signal: fetchController.signal },
              1
            );

          consecutivePollFailures = 0;

          if (!pollRes.ok) {
            throw new Error(
              pollRes.data?.error ||
                `Diagnostic status check returned HTTP ${pollRes.status}`
            );
          }

          if (pollRes.data?.status === "error") {
            throw new Error(
              pollRes.data.error || "Circuit analysis failed on the server."
            );
          }

          if (pollRes.data?.status === "done") {
            if (!pollRes.data.report || typeof pollRes.data.report !== "object") {
              throw new Error(
                "Server completed diagnostic job without returning a valid report object."
              );
            }
            finalReport = pollRes.data.report;
            usedModel = pollRes.data.modelUsed ?? usedModel;
            break;
          }
        } catch (pollErr) {
          if (
            pollErr instanceof DOMException &&
            pollErr.name === "AbortError"
          ) {
            throw pollErr;
          }
          const msg =
            pollErr instanceof Error ? pollErr.message : String(pollErr);
          const isTransient =
            msg.includes("Failed to fetch") ||
            msg.includes("still starting up");
          consecutivePollFailures += 1;
          if (isTransient && consecutivePollFailures <= 5) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            continue;
          }
          throw pollErr;
        }
      }

      if (!finalReport) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }

      setAnalysisStage("formatting");

      const newReport = normalizeClientReport(finalReport);
      const newSessionId = `session-${Date.now()}`;
      const thumbnail = await createImageThumbnail(breadboardImage.previewUrl);
      const secondaryThumbnail = secondaryBreadboardImage
        ? await createImageThumbnail(secondaryBreadboardImage.previewUrl)
        : undefined;

      await new Promise((resolve) => setTimeout(resolve, 180));

      const savedSession: SavedSession = {
        id: newSessionId,
        componentName:
          newReport.hardware_summary.component_name || "Circuit Analysis",
        symptomSummary: problemDescription.trim().slice(0, 120),
        problemDescription: problemDescription.trim(),
        timestamp: new Date().toISOString(),
        modelUsed: usedModel,
        datasheetMeta: datasheets.map((d) => ({
          id: d.id,
          name: d.name,
          size: d.size,
        })),
        breadboardImageName: breadboardImage.name,
        breadboardThumbnail: thumbnail,
        secondaryBreadboardImageName: secondaryBreadboardImage?.name,
        secondaryBreadboardThumbnail: secondaryThumbnail,
        report: newReport,
        checkedTests: {},
        chatTurns: [],
      };

      setReport(newReport);
      setReportModelUsed(usedModel);
      setCheckedTests({});
      setChatTurns([]);
      setActiveTab("diagnosis");
      setActiveSessionId(newSessionId);
      setSessions((prev) => [savedSession, ...prev]);

      void saveSessionAssets(newSessionId, {
        datasheets,
        breadboardImage,
        secondaryBreadboardImage,
      });
    } catch (err) {
      console.error("[CircuitMind AI] Analyze Circuit error:", err);
      if (err instanceof DOMException && err.name === "AbortError") {
        setDiagnosticError(
          "Circuit analysis timed out after 120 seconds. Please check your connection and try again."
        );
      } else {
        setDiagnosticError(
          err instanceof Error
            ? err.message
            : `Unexpected error while running circuit analysis: ${String(err)}`
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsDiagnosing(false);
      setAnalysisStage(null);
    }
  };

  const handleToggleTest = (idx: number) => {
    setCheckedTests((prev) => {
      const next = { ...prev, [idx]: !prev[idx] };
      if (activeSessionId) {
        updateSessionRecord(activeSessionId, (s) => ({
          ...s,
          checkedTests: next,
        }));
      }
      return next;
    });
  };

  const handleResetTests = () => {
    setCheckedTests({});
    if (activeSessionId) {
      updateSessionRecord(activeSessionId, (s) => ({
        ...s,
        checkedTests: {},
      }));
    }
  };

  const handleSendFollowUp = async (
    text: string,
    followUpImage?: { mimeType: string; base64: string; previewUrl: string }
  ) => {
    if (!report) return;

    setChatError(null);
    setIsChatSending(true);

    const nowLabel = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const userTurn: ChatTurn = {
      id: `user-${Date.now()}`,
      role: "user",
      text,
      imagePreviewUrl: followUpImage?.previewUrl,
      imagePayload: followUpImage
        ? { mimeType: followUpImage.mimeType, base64: followUpImage.base64 }
        : undefined,
      timestamp: nowLabel,
    };

    const previousHistory = chatTurns.map((t) => ({
      role: t.role,
      text: t.text,
      imagePayload: t.imagePayload,
    }));

    const nextTurnsAfterUser = [...chatTurns, userTurn];
    setChatTurns(nextTurnsAfterUser);

    const fetchController = new AbortController();
    const timeoutId = window.setTimeout(() => fetchController.abort(), 120000);

    try {
      interface FollowUpStartResponse {
        jobId?: string;
        activeModel?: string;
        error?: string;
      }

      const startRes = await fetchJsonWithTransientRetry<FollowUpStartResponse>(
        "/api/follow-up/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            datasheets: datasheets.map((d) => ({
              name: d.name,
              mimeType: d.mimeType,
              base64: d.base64,
            })),
            primaryImage: breadboardImage?.base64
              ? {
                  mimeType: breadboardImage.mimeType,
                  base64: breadboardImage.base64,
                }
              : undefined,
            secondaryImage: secondaryBreadboardImage?.base64
              ? {
                  mimeType: secondaryBreadboardImage.mimeType,
                  base64: secondaryBreadboardImage.base64,
                }
              : undefined,
            problemDescription: problemDescription.trim(),
            previousReport: report,
            history: previousHistory,
            message: text,
            followUpImage: followUpImage
              ? { mimeType: followUpImage.mimeType, base64: followUpImage.base64 }
              : undefined,
          }),
          signal: fetchController.signal,
        },
        3
      );

      if (!startRes.ok || !startRes.data?.jobId) {
        const snippet = startRes.rawBody.replace(/\s+/g, " ").slice(0, 260);
        throw new Error(
          startRes.data?.error ||
            `Follow-up request returned HTTP ${startRes.status}${snippet ? `: ${snippet}` : ""}`
        );
      }

      interface FollowUpStatusResponse {
        status?: "running" | "done" | "error";
        reply?: string;
        modelUsed?: string;
        error?: string;
      }

      const jobId = startRes.data.jobId;
      let replyText: string | null = null;
      let usedModel = startRes.data.activeModel || "gemini-3.8-flash";
      let consecutivePollFailures = 0;

      while (!fetchController.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (fetchController.signal.aborted) {
          throw new DOMException("The operation was aborted.", "AbortError");
        }

        try {
          const pollRes =
            await fetchJsonWithTransientRetry<FollowUpStatusResponse>(
              `/api/follow-up/status/${encodeURIComponent(jobId)}`,
              { method: "GET", signal: fetchController.signal },
              1
            );
          consecutivePollFailures = 0;

          if (!pollRes.ok) {
            throw new Error(
              pollRes.data?.error ||
                `Follow-up status check returned HTTP ${pollRes.status}`
            );
          }

          if (pollRes.data?.status === "error") {
            throw new Error(
              pollRes.data.error || "Follow-up request failed on the server."
            );
          }

          if (pollRes.data?.status === "done") {
            if (!pollRes.data.reply) {
              throw new Error(
                "Server completed follow-up job without returning a reply."
              );
            }
            replyText = pollRes.data.reply;
            usedModel = pollRes.data.modelUsed ?? usedModel;
            break;
          }
        } catch (pollErr) {
          if (
            pollErr instanceof DOMException &&
            pollErr.name === "AbortError"
          ) {
            throw pollErr;
          }
          const msg =
            pollErr instanceof Error ? pollErr.message : String(pollErr);
          const isTransient =
            msg.includes("Failed to fetch") ||
            msg.includes("still starting up");
          consecutivePollFailures += 1;
          if (isTransient && consecutivePollFailures <= 5) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            continue;
          }
          throw pollErr;
        }
      }

      if (!replyText) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }

      const modelTurn: ChatTurn = {
        id: `model-${Date.now()}`,
        role: "model",
        text: replyText,
        modelUsed: usedModel,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      const finalTurns = [...nextTurnsAfterUser, modelTurn];
      setChatTurns(finalTurns);

      if (activeSessionId) {
        const compressedPreview = followUpImage?.previewUrl
          ? await createImageThumbnail(followUpImage.previewUrl, 280, 0.7)
          : undefined;
        updateSessionRecord(activeSessionId, (s) => ({
          ...s,
          chatTurns: finalTurns.map((t) => ({
            id: t.id,
            role: t.role,
            text: t.text,
            modelUsed: t.modelUsed,
            imagePreviewUrl:
              t.id === userTurn.id ? compressedPreview : t.imagePreviewUrl,
            timestamp: t.timestamp,
          })),
        }));
      }
    } catch (err) {
      console.error("[CircuitMind AI] Follow-Up Chat error:", err);
      if (err instanceof DOMException && err.name === "AbortError") {
        setChatError("Follow-up request timed out after 120 seconds.");
      } else {
        setChatError(
          err instanceof Error
            ? err.message
            : `Unable to send follow-up message: ${String(err)}`
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsChatSending(false);
    }
  };

  return (
    <>
      <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#1E293B] lg:h-screen lg:flex-row lg:overflow-hidden print:hidden">
        {/* Zone 1: Left History Sidebar (260px, collapsible) */}
        <HistorySidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(true)}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onNewSession={handleNewSession}
          onSelectSession={(s) => void handleSelectSession(s)}
          onDeleteSession={handleDeleteSession}
        />

        {/* Zone 2: Center-Left Input Panel (380px) */}
        <InputPanel
          datasheets={datasheets}
          onAddDatasheets={(files) =>
            setDatasheets((prev) => [...prev, ...files])
          }
          onRemoveDatasheet={(id) =>
            setDatasheets((prev) => prev.filter((f) => f.id !== id))
          }
          breadboardImage={breadboardImage}
          onBreadboardImageChange={setBreadboardImage}
          secondaryBreadboardImage={secondaryBreadboardImage}
          onSecondaryBreadboardImageChange={setSecondaryBreadboardImage}
          problemDescription={problemDescription}
          onProblemDescriptionChange={setProblemDescription}
          onAnalyzeCircuit={() => void handleAnalyzeCircuit()}
          isLoading={isDiagnosing}
          analysisStage={analysisStage}
          errorMessage={diagnosticError}
          onOpenZoom={(src, filename) => setZoomModal({ src, filename })}
        />

        {/* Zone 3: Main Right Tabbed Workspace (flexible width) */}
        <WorkspacePanel
          isSidebarCollapsed={isSidebarCollapsed}
          onExpandSidebar={() => setIsSidebarCollapsed(false)}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          report={report}
          modelUsed={reportModelUsed}
          isLoading={isDiagnosing}
          analysisStage={analysisStage}
          errorMessage={diagnosticError}
          onDismissError={() => setDiagnosticError(null)}
          datasheetsCount={datasheets.length}
          hasBreadboardImage={Boolean(breadboardImage)}
          hasProblemDescription={problemDescription.trim().length > 0}
          hasCachedDatasheets={datasheets.length > 0}
          checkedTests={checkedTests}
          onToggleTest={handleToggleTest}
          onResetTests={handleResetTests}
          chatTurns={chatTurns}
          isChatSending={isChatSending}
          chatError={chatError}
          onSendFollowUp={handleSendFollowUp}
          onOpenZoom={(src, filename) => setZoomModal({ src, filename })}
          problemDescription={problemDescription}
          datasheetNames={datasheets.map((d) => d.name)}
        />

        {zoomModal && (
          <ImageLightboxModal
            src={zoomModal.src}
            alt={zoomModal.filename}
            filename={zoomModal.filename}
            onClose={() => setZoomModal(null)}
          />
        )}
      </div>

      {/* Print-only full report layout */}
      <PrintReportView
        report={report}
        modelUsed={reportModelUsed}
        problemDescription={problemDescription}
        datasheetNames={datasheets.map((d) => d.name)}
        checkedTests={checkedTests}
      />
    </>
  );
}
