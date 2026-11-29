// Normaliza los dos formatos de aviso de CSP a una línea corta para los logs:
// - report-uri: { "csp-report": { "violated-directive", "blocked-uri", ... } }
// - report-to (Reporting API): [{ "type": "csp-violation", "url", "body": { effectiveDirective, blockedURL, ... } }]
// Solo se guardan directiva, recurso bloqueado y página (sin query string) para no loguear datos personales.

export type CspViolation = {
  directive: string;
  blocked: string;
  page: string;
  disposition: string;
};

const MAX_REPORTS = 20;

function str(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 300) : "";
}

// Quita query string y fragmento (pueden traer tokens o ids).
function stripQuery(value: string): string {
  const cut = value.search(/[?#]/);
  return cut === -1 ? value : value.slice(0, cut);
}

function fromLegacy(report: Record<string, unknown>): CspViolation {
  return {
    directive: str(report["effective-directive"]) || str(report["violated-directive"]),
    blocked: stripQuery(str(report["blocked-uri"])),
    page: stripQuery(str(report["document-uri"])),
    disposition: str(report["disposition"]),
  };
}

function fromReportingApi(report: Record<string, unknown>): CspViolation | null {
  if (report.type !== "csp-violation") return null;
  const body = (report.body ?? {}) as Record<string, unknown>;
  return {
    directive: str(body.effectiveDirective),
    blocked: stripQuery(str(body.blockedURL)),
    page: stripQuery(str(body.documentURL) || str(report.url)),
    disposition: str(body.disposition),
  };
}

export function summarizeCspReports(payload: unknown): CspViolation[] {
  if (Array.isArray(payload)) {
    return payload
      .slice(0, MAX_REPORTS)
      .map((item) => (item && typeof item === "object" ? fromReportingApi(item as Record<string, unknown>) : null))
      .filter((item): item is CspViolation => item !== null && item.directive !== "");
  }
  if (payload && typeof payload === "object") {
    const legacy = (payload as Record<string, unknown>)["csp-report"];
    if (legacy && typeof legacy === "object") {
      const line = fromLegacy(legacy as Record<string, unknown>);
      return line.directive ? [line] : [];
    }
  }
  return [];
}
