import { LIMITS } from "./limits";
import type { Diagnostic, DiagnosticSeverity } from "./types";

export class DiagnosticsCollector {
  private readonly entries = new Map<string, Diagnostic>();

  add(
    code: string,
    severity: DiagnosticSeverity,
    message: string,
    detail?: string,
  ): void {
    const key = `${code}\u0000${message}`;
    const existing = this.entries.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.detail && detail) existing.detail = truncate(detail);
      return;
    }
    this.entries.set(key, {
      code,
      severity,
      message,
      ...(detail ? { detail: truncate(detail) } : {}),
      count: 1,
    });
  }

  info(code: string, message: string, detail?: string): void {
    this.add(code, "info", message, detail);
  }

  warn(code: string, message: string, detail?: string): void {
    this.add(code, "warning", message, detail);
  }

  error(code: string, message: string, detail?: string): void {
    this.add(code, "error", message, detail);
  }

  list(): Diagnostic[] {
    const order: Record<DiagnosticSeverity, number> = {
      error: 0,
      warning: 1,
      info: 2,
    };
    return [...this.entries.values()].sort(
      (a, b) => order[a.severity] - order[b.severity],
    );
  }

  merge(items: readonly Diagnostic[]): void {
    for (const item of items) {
      this.add(item.code, item.severity, item.message, item.detail);
      if (item.count > 1) {
        const existing = this.entries.get(`${item.code}\u0000${item.message}`);
        if (existing) existing.count += item.count - 1;
      }
    }
  }
}

function truncate(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.length <= LIMITS.maxDiagnosticDetail) return compact;
  return `${compact.slice(0, LIMITS.maxDiagnosticDetail - 1)}…`;
}
