import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  FileText,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  AnalysisStage,
  UploadedFilePayload,
  UploadedImagePayload,
} from "../types/diagnostics";
import {
  compressBreadboardImage,
  formatBytes,
  readFileAsBase64,
  validateImageFile,
  validatePdfFile,
} from "../utils/fileUtils";

interface InputPanelProps {
  datasheets: UploadedFilePayload[];
  onAddDatasheets: (files: UploadedFilePayload[]) => void;
  onRemoveDatasheet: (id: string) => void;
  breadboardImage: UploadedImagePayload | null;
  onBreadboardImageChange: (file: UploadedImagePayload | null) => void;
  secondaryBreadboardImage: UploadedImagePayload | null;
  onSecondaryBreadboardImageChange: (file: UploadedImagePayload | null) => void;
  problemDescription: string;
  onProblemDescriptionChange: (value: string) => void;
  onAnalyzeCircuit: () => void;
  isLoading: boolean;
  analysisStage: AnalysisStage;
  errorMessage: string | null;
  onOpenZoom: (src: string, filename: string) => void;
}

const EXAMPLE_SYMPTOMS = [
  "LEDs don't light up",
  "Sensor reads 0",
  "Chip gets hot",
  "Boot/upload failed",
];

const MAX_COMBINED_PDF_BYTES = 40 * 1024 * 1024;

export function InputPanel({
  datasheets,
  onAddDatasheets,
  onRemoveDatasheet,
  breadboardImage,
  onBreadboardImageChange,
  secondaryBreadboardImage,
  onSecondaryBreadboardImageChange,
  problemDescription,
  onProblemDescriptionChange,
  onAnalyzeCircuit,
  isLoading,
  analysisStage,
  errorMessage,
  onOpenZoom,
}: InputPanelProps) {
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const secondImgInputRef = useRef<HTMLInputElement>(null);

  const [pdfDragActive, setPdfDragActive] = useState(false);
  const [imgDragActive, setImgDragActive] = useState(false);
  const [secondImgDragActive, setSecondImgDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handlePdfFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);

    const files = Array.from(fileList);
    const currentTotal = datasheets.reduce((sum, f) => sum + f.size, 0);
    let runningTotal = currentTotal;

    const accepted: UploadedFilePayload[] = [];
    for (const file of files) {
      const validationError = validatePdfFile(file);
      if (validationError) {
        setLocalError(validationError);
        return;
      }
      if (runningTotal + file.size > MAX_COMBINED_PDF_BYTES) {
        setLocalError(
          `Adding "${file.name}" exceeds the 40 MB combined datasheet limit.`
        );
        return;
      }
      runningTotal += file.size;
      try {
        const { base64 } = await readFileAsBase64(file);
        accepted.push({
          id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          mimeType: "application/pdf",
          base64,
        });
      } catch (err) {
        setLocalError(
          err instanceof Error ? err.message : `Failed to read "${file.name}".`
        );
        return;
      }
    }

    if (accepted.length > 0) {
      onAddDatasheets(accepted);
    }
  };

  const handleImageFile = async (
    file: File | undefined,
    target: "primary" | "secondary"
  ) => {
    if (!file) return;
    setLocalError(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setLocalError(validationError);
      return;
    }
    try {
      const compressed = await compressBreadboardImage(file, 1600, 0.85);
      const payload: UploadedImagePayload = {
        id: `img-${target}-${Date.now()}`,
        name: file.name,
        size: compressed.size,
        mimeType: compressed.mimeType,
        base64: compressed.base64,
        previewUrl: compressed.dataUrl,
      };
      if (target === "primary") {
        onBreadboardImageChange(payload);
      } else {
        onSecondaryBreadboardImageChange(payload);
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Failed to process image file."
      );
    }
  };

  const onPdfInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handlePdfFiles(e.target.files);
    e.target.value = "";
  };

  const onImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleImageFile(e.target.files?.[0], "primary");
    e.target.value = "";
  };

  const onSecondImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleImageFile(e.target.files?.[0], "secondary");
    e.target.value = "";
  };

  const onPdfDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setPdfDragActive(false);
    void handlePdfFiles(e.dataTransfer.files);
  };

  const onImgDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setImgDragActive(false);
    void handleImageFile(e.dataTransfer.files?.[0], "primary");
  };

  const onSecondImgDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setSecondImgDragActive(false);
    void handleImageFile(e.dataTransfer.files?.[0], "secondary");
  };

  const applyExampleChip = (chip: string) => {
    const trimmed = problemDescription.trim();
    if (!trimmed) {
      onProblemDescriptionChange(chip);
      return;
    }
    if (trimmed.toLowerCase().includes(chip.toLowerCase())) {
      return;
    }
    onProblemDescriptionChange(`${trimmed}. ${chip}`);
  };

  const combinedError = localError || errorMessage;
  const canRun =
    datasheets.length > 0 &&
    Boolean(breadboardImage) &&
    problemDescription.trim().length > 0 &&
    !isLoading;

  return (
    <section
      id="inputs"
      aria-label="Circuit Inputs"
      className="flex w-full shrink-0 flex-col border-b border-[#E5E7EB] bg-white lg:h-full lg:w-[380px] lg:border-r lg:border-b-0"
    >
      <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
        <h2 className="text-sm font-semibold text-[#1E293B]">Circuit Inputs</h2>
        <span className="rounded-md bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#475569] tabular-nums">
          {datasheets.length} PDF{datasheets.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {/* 1. Multi-PDF Datasheet Uploader */}
        <div>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <label
              htmlFor="datasheet-upload"
              className="text-xs font-semibold text-[#1E293B]"
            >
              Component / MCU Datasheets (PDF)
            </label>
            <span className="rounded-md bg-[#F3E8FF] px-2 py-0.5 text-[11px] font-medium text-[#6B21A8]">
              Multi-PDF
            </span>
          </div>

          <input
            ref={pdfInputRef}
            id="datasheet-upload"
            type="file"
            multiple
            accept=".pdf,application/pdf"
            onChange={onPdfInputChange}
            className="sr-only"
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => pdfInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pdfInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setPdfDragActive(true);
            }}
            onDragLeave={() => setPdfDragActive(false)}
            onDrop={onPdfDrop}
            className={`flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-4 text-center transition-colors focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
              pdfDragActive
                ? "border-[#5B6AD0] bg-[#EEF2FF]"
                : "border-[#CBD5E1] bg-[#FAF9F6] hover:border-[#94A3B8] hover:bg-[#F3F2EE]"
            }`}
          >
            {datasheets.length === 0 ? (
              <Upload className="h-4 w-4 shrink-0 text-[#64748B]" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4 shrink-0 text-[#5B6AD0]" aria-hidden="true" />
            )}
            <span className="text-xs font-medium text-[#1E293B]">
              {datasheets.length === 0
                ? "Drop datasheet PDFs or click to upload"
                : "Add another component datasheet PDF"}
            </span>
          </div>

          {datasheets.length > 0 && (
            <ul className="mt-3 space-y-2">
              {datasheets.map((file) => (
                <li
                  key={file.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#6B21A8]">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className="truncate text-xs font-medium text-[#1E293B]"
                        title={file.name}
                      >
                        {file.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveDatasheet(file.id)}
                    aria-label={`Remove ${file.name}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#FEE2E2] hover:text-[#991B1B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 2. Breadboard Photo Uploader */}
        <div className="border-t border-[#E5E7EB] pt-5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <label
              htmlFor="breadboard-upload"
              className="text-xs font-semibold text-[#1E293B]"
            >
              Breadboard Photograph
            </label>
            <span className="rounded-md bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-medium text-[#075985]">
              PNG / JPG / WEBP
            </span>
          </div>

          <input
            ref={imgInputRef}
            id="breadboard-upload"
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            onChange={onImageInputChange}
            className="sr-only"
          />

          {!breadboardImage ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => imgInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  imgInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setImgDragActive(true);
              }}
              onDragLeave={() => setImgDragActive(false)}
              onDrop={onImgDrop}
              className={`flex min-h-[124px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-4 text-center transition-colors focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
                imgDragActive
                  ? "border-[#5B6AD0] bg-[#EEF2FF]"
                  : "border-[#CBD5E1] bg-[#FAF9F6] hover:border-[#94A3B8] hover:bg-[#F3F2EE]"
              }`}
            >
              <ImageIcon className="mb-1.5 h-5 w-5 text-[#64748B]" aria-hidden="true" />
              <p className="text-xs font-medium text-[#1E293B]">
                Drop breadboard photo or click to upload
              </p>
              <p className="mt-1 text-[11px] text-[#64748B]">
                Clear top-down angle shows IC notches &amp; rails
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="group relative aspect-video w-full overflow-hidden bg-[#F1F5F9]">
                <img
                  src={breadboardImage.previewUrl}
                  alt={`Breadboard photo: ${breadboardImage.name}`}
                  referrerPolicy="no-referrer"
                  onClick={() =>
                    onOpenZoom(breadboardImage.previewUrl, breadboardImage.name)
                  }
                  className="h-full w-full cursor-zoom-in object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                />
                <button
                  type="button"
                  onClick={() =>
                    onOpenZoom(breadboardImage.previewUrl, breadboardImage.name)
                  }
                  className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#1E293B] shadow-sm transition-colors hover:bg-white whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                >
                  <Maximize2 className="h-3 w-3 text-[#5B6AD0]" aria-hidden="true" />
                  Zoom
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] bg-white px-3.5 py-2.5">
                <div className="min-w-0">
                  <p
                    className="truncate text-xs font-medium text-[#1E293B]"
                    title={breadboardImage.name}
                  >
                    {breadboardImage.name}
                  </p>
                  <p className="text-[11px] text-[#64748B] tabular-nums">
                    {formatBytes(breadboardImage.size)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#1E293B] transition-colors hover:bg-[#F3F2EE] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => onBreadboardImageChange(null)}
                    aria-label="Remove breadboard photo"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] text-[#64748B] transition-colors hover:border-[#FCA5A5] hover:bg-[#FEE2E2] hover:text-[#991B1B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Optional 2nd Angle / Close-Up Photo Slot */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label
                htmlFor="breadboard-second-upload"
                className="text-xs font-semibold text-[#1E293B]"
              >
                2nd Angle / Close-Up Photo
              </label>
              <span className="rounded-md border border-[#CBD5E1] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#475569]">
                Optional
              </span>
            </div>

            <input
              ref={secondImgInputRef}
              id="breadboard-second-upload"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              onChange={onSecondImageInputChange}
              className="sr-only"
            />

            {!secondaryBreadboardImage ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => secondImgInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    secondImgInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setSecondImgDragActive(true);
                }}
                onDragLeave={() => setSecondImgDragActive(false)}
                onDrop={onSecondImgDrop}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
                  secondImgDragActive
                    ? "border-[#5B6AD0] bg-[#EEF2FF]"
                    : "border-[#CBD5E1] bg-[#FAF9F6] hover:border-[#94A3B8] hover:bg-[#F3F2EE]"
                }`}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#075985]">
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#1E293B]">
                    Add side-angle or close-up photo
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    Helps resolve obscured pins &amp; IC markings
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="group relative aspect-video w-full overflow-hidden bg-[#F1F5F9]">
                  <img
                    src={secondaryBreadboardImage.previewUrl}
                    alt={`2nd angle breadboard photo: ${secondaryBreadboardImage.name}`}
                    referrerPolicy="no-referrer"
                    onClick={() =>
                      onOpenZoom(
                        secondaryBreadboardImage.previewUrl,
                        secondaryBreadboardImage.name
                      )
                    }
                    className="h-full w-full cursor-zoom-in object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onOpenZoom(
                        secondaryBreadboardImage.previewUrl,
                        secondaryBreadboardImage.name
                      )
                    }
                    className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#1E293B] shadow-sm transition-colors hover:bg-white whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    <Maximize2 className="h-3 w-3 text-[#5B6AD0]" aria-hidden="true" />
                    Zoom
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] bg-white px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p
                      className="truncate text-xs font-medium text-[#1E293B]"
                      title={secondaryBreadboardImage.name}
                    >
                      {secondaryBreadboardImage.name}
                    </p>
                    <p className="text-[11px] text-[#64748B] tabular-nums">
                      {formatBytes(secondaryBreadboardImage.size)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => secondImgInputRef.current?.click()}
                      className="rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#1E293B] transition-colors hover:bg-[#F3F2EE] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => onSecondaryBreadboardImageChange(null)}
                      aria-label="Remove 2nd angle breadboard photo"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] text-[#64748B] transition-colors hover:border-[#FCA5A5] hover:bg-[#FEE2E2] hover:text-[#991B1B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Symptom / Problem Description */}
        <div className="border-t border-[#E5E7EB] pt-5">
          <label
            htmlFor="problem-description"
            className="mb-2.5 block text-xs font-semibold text-[#1E293B]"
          >
            Symptom / Problem Description
          </label>
          <textarea
            id="problem-description"
            rows={4}
            value={problemDescription}
            onChange={(e) => onProblemDescriptionChange(e.target.value)}
            placeholder="Describe supply voltage, MCU/sensor model, and observed failure (e.g., 5V supply, ESP32 fails to boot or sensor reads 0)..."
            className="w-full rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3.5 py-2.5 text-xs leading-relaxed text-[#1E293B] placeholder:text-[#94A3B8] transition-colors focus:border-[#5B6AD0] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B6AD0]/15"
          />

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {EXAMPLE_SYMPTOMS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => applyExampleChip(chip)}
                className="rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 py-1 text-[11px] font-medium text-[#475569] transition-colors hover:border-[#5B6AD0] hover:bg-[#EEF2FF] hover:text-[#1E293B] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pinned Primary Analyze Action */}
      <div className="border-t border-[#E5E7EB] bg-[#FAF9F6] p-4">
        {combinedError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] p-3 text-xs leading-relaxed text-[#991B1B]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B]"
              aria-hidden="true"
            />
            <span className="break-words">{combinedError}</span>
          </div>
        )}

        {isLoading && (
          <div className="mb-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#5B6AD0] tabular-nums">
              <span>
                {analysisStage === "preparing"
                  ? "Step 1/3 · Preparing files"
                  : analysisStage === "formatting"
                    ? "Step 3/3 · Formatting report"
                    : "Step 2/3 · Analyzing datasheet & wiring"}
              </span>
              <span className="font-mono">
                {analysisStage === "preparing"
                  ? "33%"
                  : analysisStage === "formatting"
                    ? "95%"
                    : "68%"}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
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
        )}

        <button
          type="button"
          onClick={onAnalyzeCircuit}
          disabled={!canRun}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#5B6AD0] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-colors hover:bg-[#4A58B8] disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] disabled:shadow-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B6AD0]"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>
                {analysisStage === "preparing"
                  ? "Preparing files..."
                  : analysisStage === "formatting"
                    ? "Formatting report..."
                    : "Analyzing datasheet & wiring..."}
              </span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Analyze Circuit</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
