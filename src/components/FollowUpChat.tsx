import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertCircle,
  Camera,
  Loader2,
  MessageSquare,
  Send,
  X,
} from "lucide-react";
import type { ChatTurn } from "../types/diagnostics";
import { compressBreadboardImage, validateImageFile } from "../utils/fileUtils";

interface FollowUpChatProps {
  turns: ChatTurn[];
  isSending: boolean;
  errorMessage: string | null;
  followUpSuggestions: string[];
  hasCachedDatasheets: boolean;
  onSendMessage: (
    text: string,
    followUpImage?: { mimeType: string; base64: string; previewUrl: string }
  ) => Promise<void>;
  onOpenZoom: (src: string, filename: string) => void;
}

export function FollowUpChat({
  turns,
  isSending,
  errorMessage,
  followUpSuggestions,
  hasCachedDatasheets,
  onSendMessage,
  onOpenZoom,
}: FollowUpChatProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [draft, setDraft] = useState("");
  const [attachedPhoto, setAttachedPhoto] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
  } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length, isSending]);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError(null);
    const err = validateImageFile(file);
    if (err) {
      setPhotoError(err);
      return;
    }

    try {
      const compressed = await compressBreadboardImage(file, 1600, 0.85);
      setAttachedPhoto({
        name: file.name,
        mimeType: compressed.mimeType,
        base64: compressed.base64,
        previewUrl: compressed.dataUrl,
      });
    } catch (readErr) {
      setPhotoError(
        readErr instanceof Error ? readErr.message : "Unable to read photo."
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if ((!trimmed && !attachedPhoto) || isSending) return;

    const photoToSend = attachedPhoto
      ? {
          mimeType: attachedPhoto.mimeType,
          base64: attachedPhoto.base64,
          previewUrl: attachedPhoto.previewUrl,
        }
      : undefined;

    setDraft("");
    setAttachedPhoto(null);
    setPhotoError(null);

    await onSendMessage(
      trimmed ||
        "Inspect this second-angle breadboard photograph and re-evaluate any obscured pins.",
      photoToSend
    );
  };

  const displayError = photoError || errorMessage;

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Chat Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1E293B]">
            <MessageSquare className="h-4 w-4 text-[#5B6AD0]" aria-hidden="true" />
            Follow-Up Hardware Debugging Chat
          </h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            {hasCachedDatasheets
              ? "Datasheets, primary breadboard photo, and diagnostic report are active in context."
              : "Diagnostic report and symptom history are active in context. Attach a photo or re-upload PDFs on the left if needed."}
          </p>
        </div>
        <span className="rounded-md bg-[#F1F5F9] px-2.5 py-1 font-mono text-xs text-[#475569] tabular-nums">
          {turns.length} {turns.length === 1 ? "turn" : "turns"}
        </span>
      </div>

      {/* Scrollable Messages Area */}
      <div className="flex-1 space-y-4 overflow-y-auto bg-[#FAF9F6]/60 p-5">
        {turns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-5">
            <p className="text-xs font-semibold text-[#1E293B]">
              Ask a follow-up question or upload a second-angle breadboard photo
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Share multimeter readings you measured, verify jumper swaps, or attach a close-up photo of obscured IC pins and power rails.
            </p>

            {followUpSuggestions.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[11px] font-semibold text-[#92400E]">
                  Unclear areas to clarify
                </p>
                <div className="flex flex-wrap gap-2">
                  {followUpSuggestions.slice(0, 4).map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setDraft(
                          `Regarding "${suggestion}" — here is an update / closer view: `
                        );
                        inputRef.current?.focus();
                      }}
                      className="rounded-lg border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-left text-xs font-medium text-[#92400E] transition-colors hover:border-[#FDBA74] hover:bg-[#FFEDD5] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)] ${
                turn.role === "user"
                  ? "border-[#E5E7EB] bg-[#FAF9F6]"
                  : "border-[#E5E7EB] bg-white"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[#64748B]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#1E293B]">
                    {turn.role === "user" ? "Bench Engineer" : "CircuitMind AI"}
                  </span>
                  {turn.role === "model" && turn.modelUsed && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        turn.modelUsed !== "gemini-3.8-flash"
                          ? "border border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]"
                          : "bg-[#F3E8FF] text-[#6B21A8]"
                      }`}
                    >
                      {turn.modelUsed !== "gemini-3.8-flash"
                        ? `Fallback: ${turn.modelUsed}`
                        : turn.modelUsed}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] tabular-nums">
                  {turn.timestamp}
                </span>
              </div>

              {turn.imagePreviewUrl && (
                <div className="mb-3">
                  <img
                    src={turn.imagePreviewUrl}
                    alt="Second-angle breadboard photograph"
                    referrerPolicy="no-referrer"
                    onClick={() =>
                      onOpenZoom(
                        turn.imagePreviewUrl!,
                        "Follow-up breadboard angle"
                      )
                    }
                    className="max-h-48 cursor-zoom-in rounded-xl border border-[#E5E7EB] bg-white object-contain"
                  />
                </div>
              )}

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#1E293B]">
                {turn.text}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs font-medium text-[#5B6AD0]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Evaluating follow-up against datasheets and circuit layout...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Pinned Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[#E5E7EB] bg-[#FAF9F6] p-4"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={handlePhotoChange}
          className="sr-only"
          aria-label="Upload second angle breadboard photo"
        />

        {attachedPhoto && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src={attachedPhoto.previewUrl}
                alt="Attached follow-up angle"
                referrerPolicy="no-referrer"
                onClick={() =>
                  onOpenZoom(attachedPhoto.previewUrl, attachedPhoto.name)
                }
                className="h-10 w-14 shrink-0 cursor-zoom-in rounded-lg border border-[#E5E7EB] object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[#1E293B]">
                  {attachedPhoto.name}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Second-angle photo attached
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAttachedPhoto(null)}
              aria-label="Remove attached photo"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] text-[#64748B] hover:border-[#FCA5A5] hover:bg-[#FEE2E2] hover:text-[#991B1B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {displayError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B]"
              aria-hidden="true"
            />
            <span>{displayError}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <textarea
            ref={inputRef}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Ask a follow-up question or share multimeter readings (Ctrl/Cmd+Enter to send)..."
            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#5B6AD0] focus:outline-none focus:ring-2 focus:ring-[#5B6AD0]/15"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSending}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1E293B] transition-colors hover:border-[#CBD5E1] hover:bg-[#F3F2EE] disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            >
              <Camera className="h-3.5 w-3.5 text-[#5B6AD0]" aria-hidden="true" />
              Attach Angled Photo
            </button>

            <button
              type="submit"
              disabled={isSending || (!draft.trim() && !attachedPhoto)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#5B6AD0] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4A58B8] disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Send
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
