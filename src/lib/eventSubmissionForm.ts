/** "2026-12-27" → "Dom 27 dic". */
export function submissionDateLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return "";
  // Es un día del calendario, sin hora ni zona: se arma y se lee en UTC.
  const text = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)))
    .replace(/[.,]/g, "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** El link como se manda: sin espacios y con https:// si se escribió sin esquema ("venti.com.uy/colyn"). */
export function submissionTicketUrl(raw: string): string {
  const value = raw.trim();
  if (!value || /^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return /^[^\s/@]+\.[^\s/@]+(\/\S*)?$/.test(value) ? `https://${value}` : value;
}
