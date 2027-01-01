import React from "react";
import { AlertTriangle, RefreshCw, Home, Trash2 } from "lucide-react";
import { pruneStbaLocalStorageCaches } from "../utils/safeStorage";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  compact?: boolean;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "An unexpected display error occurred.";
    return {
      hasError: true,
      errorMessage: msg,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(
      `[STBA ErrorBoundary${this.props.scopeLabel ? `:${this.props.scopeLabel}` : ""}] Caught runtime error:`,
      error,
      info?.componentStack
    );
  }

  private handleResetView = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  private handleClearStudyCacheAndReload = () => {
    try {
      pruneStbaLocalStorageCaches();
    } catch {
      // Ignore storage failures
    }
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleReturnDashboard = () => {
    this.setState({ hasError: false, errorMessage: "" });
    if (typeof window !== "undefined") {
      window.location.hash = "#/dashboard";
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div
          id="stba-panel-error-recovery"
          className="w-full h-full min-h-[220px] flex flex-col items-center justify-center p-6 text-center bg-[#06162c] text-[#F4EFE6] border border-[#DFC57B]/30 rounded-xl"
        >
          <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-[#DFC57B]/50 flex items-center justify-center mb-3">
            <AlertTriangle className="w-5 h-5 text-[#F3CF65]" />
          </div>
          <h3 className="font-serif font-bold text-base text-[#F3CF65] mb-1">
            {this.props.scopeLabel || "Study Panel"} Interrupted
          </h3>
          <p className="text-xs text-slate-300 max-w-sm mb-4 leading-relaxed">
            A temporary display error occurred in this panel. Your account and cloud study notes are safe.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.handleResetView}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] text-[#06162c] font-bold text-xs cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Panel</span>
            </button>
            <button
              type="button"
              onClick={this.handleClearStudyCacheAndReload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-[#DFC57B]/35 text-[#F4EFE6] font-semibold text-xs cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#F3CF65]" />
              <span>Refresh Cache</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        id="stba-global-error-recovery"
        className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 bg-[#06162c] text-[#F4EFE6] font-sans"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#0B1E3B] border border-[#DFC57B]/45 shadow-2xl p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#C9973A]/15 border border-[#DFC57B]/50 flex items-center justify-center">
            <AlertTriangle className="w-7 h-7 text-[#F3CF65]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-serif font-bold text-xl text-[#F3CF65]">
              Study Workspace Recovery
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              We caught an unexpected display error so your session did not hang. Your account, notebook, and progress remain safely stored.
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="text-left px-3 py-2 rounded-lg bg-[#06162c]/80 border border-white/10 text-[11px] font-mono text-amber-200/90 break-words max-h-24 overflow-y-auto">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleResetView}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C9973A] hover:bg-[#d8a542] text-[#06162c] font-bold text-sm cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recover Current View</span>
            </button>

            <button
              type="button"
              onClick={this.handleClearStudyCacheAndReload}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0d3060] hover:bg-[#123d7a] border border-[#DFC57B]/40 text-white font-semibold text-sm cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4 text-[#F3CF65]" />
              <span>Reset Local Study Cache &amp; Reload</span>
            </button>

            <button
              type="button"
              onClick={this.handleReturnDashboard}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-xs cursor-pointer transition-colors"
            >
              <Home className="w-3.5 h-3.5 text-[#DFC57B]" />
              <span>Return to Dashboard</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;
