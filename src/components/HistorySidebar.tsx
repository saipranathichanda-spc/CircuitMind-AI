import {
  Cpu,
  Image as ImageIcon,
  PanelLeftClose,
  Plus,
  Trash2,
} from "lucide-react";
import type { SavedSession } from "../types/diagnostics";

interface HistorySidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  sessions: SavedSession[];
  activeSessionId: string | null;
  onNewSession: () => void;
  onSelectSession: (session: SavedSession) => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatRelativeTime(iso: string): string {
  try {
    const date = new Date(iso);
    const now = new Date();
    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    if (sameDay) {
      return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function HistorySidebar({
  isCollapsed,
  onToggleCollapse,
  sessions,
  activeSessionId,
  onNewSession,
  onSelectSession,
  onDeleteSession,
}: HistorySidebarProps) {
  if (isCollapsed) {
    return null;
  }

  return (
    <aside
      aria-label="Diagnostic Session History"
      className="flex w-full shrink-0 flex-col border-b border-[#E6E4DD] bg-[#F3F2EE] lg:h-full lg:w-[260px] lg:border-r lg:border-b-0"
    >
      {/* Logo & Collapse */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E6E4DD] px-4 py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BAE6FD] bg-[#E0F2FE] text-[#075985]">
            <Cpu className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="truncate font-display text-sm font-semibold tracking-tight text-[#1E293B]">
            CircuitMind AI
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-[#64748B] transition-colors hover:border-[#E6E4DD] hover:bg-white hover:text-[#1E293B] focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* + New Session Button */}
      <div className="p-3.5">
        <button
          type="button"
          onClick={onNewSession}
          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-[#CBD5E1] hover:bg-[#FAF9F6] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
        >
          <Plus className="h-4 w-4 text-[#5B6AD0]" aria-hidden="true" />
          <span>New Session</span>
        </button>
      </div>

      {/* Previous Chats List */}
      <div className="flex items-center justify-between px-4 pt-1 pb-2">
        <h2 className="text-xs font-semibold text-[#64748B]">
          Previous Chats
        </h2>
        <span className="font-mono text-xs text-[#64748B] tabular-nums">
          {sessions.length}
        </span>
      </div>

      <div className="max-h-60 flex-1 overflow-y-auto px-3 pb-4 lg:max-h-none">
        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6D3CB] bg-[#FAF9F6] px-3.5 py-6 text-center">
            <p className="text-xs leading-relaxed text-[#64748B]">
              Completed circuit analyses are saved here automatically.
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <li key={session.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelectSession(session)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 pr-8 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#5B6AD0] ${
                      isActive
                        ? "border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                        : "border-transparent bg-transparent hover:border-[#E6E4DD] hover:bg-[#FAF9F6]/80"
                    }`}
                  >
                    {session.breadboardThumbnail ? (
                      <img
                        src={session.breadboardThumbnail}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="mt-0.5 h-10 w-10 shrink-0 rounded-lg border border-[#E5E7EB] object-cover bg-white"
                      />
                    ) : (
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#64748B]">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <p className="truncate text-xs font-semibold text-[#1E293B]">
                          {session.componentName || "Circuit Diagnostic"}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#64748B]">
                        {session.symptomSummary}
                      </p>
                      <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                        {formatRelativeTime(session.timestamp)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    aria-label={`Delete session ${session.componentName}`}
                    title="Delete session"
                    className="absolute top-2.5 right-2 inline-flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] opacity-0 transition-opacity hover:bg-[#FEE2E2] hover:text-[#991B1B] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#5B6AD0]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
