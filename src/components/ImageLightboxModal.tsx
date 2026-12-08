import { useEffect, useState } from "react";
import { RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

interface ImageLightboxModalProps {
  src: string;
  alt: string;
  filename?: string;
  onClose: () => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3];

export function ImageLightboxModal({
  src,
  alt,
  filename,
  onClose,
}: ImageLightboxModalProps) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = ZOOM_STEPS[zoomIndex];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") {
        setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
      }
      if (e.key === "-") {
        setZoomIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Breadboard photograph zoom viewer"
      className="fixed inset-0 z-50 flex flex-col bg-[#1E293B]/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#1E293B]">
            {filename || "Breadboard Inspection"}
          </p>
          <p className="text-xs text-[#64748B]">
            Zoom <span className="font-mono">{zoom.toFixed(1)}x</span> · Scroll to inspect pin rows and component orientation
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
            disabled={zoomIndex === 0}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-[#1E293B] transition-colors hover:bg-[#F3F2EE] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[3.5rem] text-center font-mono text-xs font-medium text-[#1E293B] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
            disabled={zoomIndex === ZOOM_STEPS.length - 1}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-[#1E293B] transition-colors hover:bg-[#F3F2EE] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex(0)}
            disabled={zoomIndex === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] px-3 text-xs font-medium text-[#1E293B] transition-colors hover:bg-[#F3F2EE] disabled:opacity-40 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#5B6AD0] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#4A58B8] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
            aria-label="Close zoom viewer"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="origin-center transition-transform duration-150 ease-out"
          style={{ transform: `scale(${zoom})` }}
        >
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className="max-h-[78vh] max-w-[90vw] rounded-xl border border-[#E5E7EB] bg-white object-contain shadow-xl"
          />
        </div>
      </div>
    </div>
  );
}
