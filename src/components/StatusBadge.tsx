import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  XCircle,
} from "lucide-react";
import type { FaultSeverity, PinoutStatus } from "../types/diagnostics";

interface SeverityBadgeProps {
  severity: FaultSeverity;
}

export function SeverityBadge({ severity }: SeverityBadgeProps) {
  switch (severity) {
    case "CRITICAL":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] px-2.5 py-1 text-xs font-semibold text-[#991B1B] whitespace-nowrap shrink-0">
          <AlertOctagon className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
          CRITICAL
        </span>
      );
    case "HIGH":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FDBA74] bg-[#FFEDD5] px-2.5 py-1 text-xs font-semibold text-[#9A3412] whitespace-nowrap shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 text-[#9A3412]" aria-hidden="true" />
          HIGH
        </span>
      );
    case "MEDIUM":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-1 text-xs font-semibold text-[#92400E] whitespace-nowrap shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 text-[#92400E]" aria-hidden="true" />
          MEDIUM
        </span>
      );
    case "LOW":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BAE6FD] bg-[#E0F2FE] px-2.5 py-1 text-xs font-semibold text-[#075985] whitespace-nowrap shrink-0">
          <Info className="h-3.5 w-3.5 text-[#075985]" aria-hidden="true" />
          LOW
        </span>
      );
  }
}

interface PinStatusBadgeProps {
  status: PinoutStatus;
}

export function PinStatusBadge({ status }: PinStatusBadgeProps) {
  switch (status) {
    case "OK":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#86EFAC] bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#166534] whitespace-nowrap shrink-0">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
          OK
        </span>
      );
    case "FAULT":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-[#FEE2E2] px-2.5 py-1 text-xs font-semibold text-[#991B1B] whitespace-nowrap shrink-0">
          <XCircle className="h-3.5 w-3.5 text-[#991B1B]" aria-hidden="true" />
          FAULT
        </span>
      );
    case "UNCLEAR":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#475569] whitespace-nowrap shrink-0">
          <HelpCircle className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
          UNCLEAR
        </span>
      );
  }
}
