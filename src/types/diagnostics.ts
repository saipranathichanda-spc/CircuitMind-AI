export type PinoutStatus = "OK" | "FAULT" | "UNCLEAR";

export type FaultSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type WorkspaceTab =
  | "diagnosis"
  | "pinout"
  | "multimeter"
  | "follow-up";

export type AnalysisStage = "preparing" | "analyzing" | "formatting" | null;

export interface HardwareSummary {
  component_name: string;
  package_type: string;
  operating_voltage_range: string;
  absolute_max_warnings: string[];
}

export interface PinoutCheck {
  component: string;
  expected_pinout: string;
  observed_connection: string;
  status: PinoutStatus;
}

export interface DiagnosticFault {
  severity: FaultSeverity;
  title: string;
  root_cause: string;
  fix_instruction: string;
}

export interface MultimeterCheck {
  check_name: string;
  meter_mode: string;
  probe_placement: string;
  expected_reading: string;
}

export interface DiagnosticsReport {
  hardware_summary: HardwareSummary;
  pinout_checks: PinoutCheck[];
  faults: DiagnosticFault[];
  multimeter_checks: MultimeterCheck[];
  follow_up_photo_requests: string[];
}

export interface UploadedFilePayload {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  base64: string;
}

export interface UploadedImagePayload extends UploadedFilePayload {
  previewUrl: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "model";
  text: string;
  modelUsed?: string;
  imagePreviewUrl?: string;
  imagePayload?: {
    mimeType: string;
    base64: string;
  };
  timestamp: string;
}

export interface SavedSession {
  id: string;
  componentName: string;
  symptomSummary: string;
  problemDescription: string;
  timestamp: string;
  modelUsed?: string;
  datasheetMeta: Array<{ id: string; name: string; size: number }>;
  breadboardImageName: string;
  breadboardThumbnail: string;
  secondaryBreadboardImageName?: string;
  secondaryBreadboardThumbnail?: string;
  report: DiagnosticsReport;
  checkedTests: Record<number, boolean>;
  chatTurns: Array<{
    id: string;
    role: "user" | "model";
    text: string;
    modelUsed?: string;
    imagePreviewUrl?: string;
    timestamp: string;
  }>;
}
