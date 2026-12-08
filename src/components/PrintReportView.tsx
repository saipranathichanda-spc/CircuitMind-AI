import type { DiagnosticsReport, FaultSeverity } from "../types/diagnostics";

interface PrintReportViewProps {
  report: DiagnosticsReport | null;
  modelUsed?: string | null;
  problemDescription: string;
  datasheetNames: string[];
  checkedTests: Record<number, boolean>;
}

const SEVERITY_ORDER: Record<FaultSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export function PrintReportView({
  report,
  modelUsed,
  problemDescription,
  datasheetNames,
  checkedTests,
}: PrintReportViewProps) {
  if (!report) return null;

  const faults = Array.isArray(report.faults) ? report.faults : [];
  const pinoutChecks = Array.isArray(report.pinout_checks) ? report.pinout_checks : [];
  const multimeterChecks = Array.isArray(report.multimeter_checks)
    ? report.multimeter_checks
    : [];
  const followUpPhotoRequests = Array.isArray(report.follow_up_photo_requests)
    ? report.follow_up_photo_requests
    : [];
  const absMaxWarnings = Array.isArray(report.hardware_summary?.absolute_max_warnings)
    ? report.hardware_summary.absolute_max_warnings
    : [];

  const sortedFaults = [...faults].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
  );

  return (
    <div className="hidden print:block bg-white text-slate-900 p-2 font-sans">
      <div className="border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900">
            CircuitMind AI — Hardware Diagnostic Report
          </h1>
          <span className="font-mono text-xs text-slate-600">
            Generated {new Date().toLocaleString()}
            {modelUsed ? ` · Model: ${modelUsed}` : ""}
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-700">
          <strong>Reported Symptom:</strong> {problemDescription || "N/A"}
        </p>
        {datasheetNames.length > 0 && (
          <p className="mt-1 font-mono text-xs text-slate-600">
            <strong>Datasheets:</strong> {datasheetNames.join(", ")}
          </p>
        )}
      </div>

      {/* Hardware Summary */}
      <section className="mb-6 break-inside-avoid">
        <h2 className="text-base font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300 pb-1 mb-3">
          1. Hardware Summary
        </h2>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Component Name</div>
            <div className="font-semibold">
              {report.hardware_summary?.component_name || "Unknown Component"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Package Type</div>
            <div className="font-mono">
              {report.hardware_summary?.package_type || "Unspecified"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Operating Voltage Range</div>
            <div className="font-mono">
              {report.hardware_summary?.operating_voltage_range || "See datasheet"}
            </div>
          </div>
        </div>

        {absMaxWarnings.length > 0 && (
          <div className="mt-3 rounded border border-red-400 bg-red-50 p-3 text-xs text-red-900">
            <div className="font-bold mb-1">Absolute Maximum Rating Warnings</div>
            <ul className="list-disc pl-4 space-y-1">
              {absMaxWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Ranked Faults */}
      <section className="mb-6">
        <h2 className="text-base font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300 pb-1 mb-3">
          2. Ranked Faults ({sortedFaults.length})
        </h2>
        {sortedFaults.length === 0 ? (
          <p className="text-sm text-slate-700">No explicit wiring faults detected.</p>
        ) : (
          <div className="space-y-3">
            {sortedFaults.map((f, idx) => (
              <div
                key={idx}
                className="break-inside-avoid rounded border border-slate-300 p-3 text-sm"
              >
                <div className="font-bold text-slate-900">
                  [{f.severity}] {f.title}
                </div>
                <p className="mt-1 text-xs text-slate-700">
                  <strong>Root Cause:</strong> {f.root_cause}
                </p>
                <p className="mt-1 text-xs text-slate-900">
                  <strong>Fix:</strong> {f.fix_instruction}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pinout Table */}
      <section className="mb-6">
        <h2 className="text-base font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300 pb-1 mb-3">
          3. Pinout &amp; Peripherals Verification
        </h2>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-400 text-left">
              <th className="py-2 pr-3">Component / Pin</th>
              <th className="py-2 pr-3">Expected Pinout &amp; Capabilities</th>
              <th className="py-2 pr-3">Observed Connection</th>
              <th className="py-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {pinoutChecks.map((p, idx) => (
              <tr key={idx} className="break-inside-avoid align-top">
                <td className="py-2 pr-3 font-mono font-semibold">{p.component}</td>
                <td className="py-2 pr-3">{p.expected_pinout}</td>
                <td className="py-2 pr-3">{p.observed_connection}</td>
                <td className="py-2 text-right font-mono font-bold">{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Multimeter Checklist */}
      <section className="mb-6">
        <h2 className="text-base font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300 pb-1 mb-3">
          4. Multimeter Verification Checklist
        </h2>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-400 text-left">
              <th className="py-2 pr-3">Done</th>
              <th className="py-2 pr-3">Check Name</th>
              <th className="py-2 pr-3">Meter Mode</th>
              <th className="py-2 pr-3">Probe Placement</th>
              <th className="py-2">Expected Reading</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {multimeterChecks.map((m, idx) => (
              <tr key={idx} className="break-inside-avoid align-top">
                <td className="py-2 pr-3 font-mono">
                  {checkedTests[idx] ? "[X]" : "[ ]"}
                </td>
                <td className="py-2 pr-3 font-semibold">{m.check_name}</td>
                <td className="py-2 pr-3 font-mono">{m.meter_mode}</td>
                <td className="py-2 pr-3">{m.probe_placement}</td>
                <td className="py-2 font-mono">{m.expected_reading}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {followUpPhotoRequests.length > 0 && (
        <section className="break-inside-avoid">
          <h2 className="text-base font-bold uppercase tracking-wide text-slate-800 border-b border-slate-300 pb-1 mb-2">
            5. Follow-Up Photo Requests
          </h2>
          <ul className="list-disc pl-4 text-xs space-y-1">
            {followUpPhotoRequests.map((req, i) => (
              <li key={i}>{req}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
