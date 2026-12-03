"use client";

/**
 * Último recurso: se rompió el layout raíz. Reemplaza todo el documento, así que no hay estilos globales:
 * va con estilos en línea y los colores de la marca.
 */
export default function GlobalError({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100dvh", background: "#0A0B0D", color: "#F2F3EF", fontFamily: "system-ui, -apple-system, sans-serif", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 24 }}>
        <title>root</title>
        <div role="alert" style={{ maxWidth: 320 }}>
          <p style={{ fontSize: 18, fontWeight: 600, margin: "0 0 8px" }}>Algo salió mal</p>
          <p style={{ fontSize: 14, color: "#A3A69E", margin: "0 0 20px" }}>No pudimos abrir root. Revisá tu conexión y probá de nuevo.</p>
          <button type="button" onClick={() => unstable_retry()} style={{ height: 44, padding: "0 20px", borderRadius: 10, border: 0, background: "#D4FF00", color: "#0A0B0D", fontWeight: 700, fontSize: 14 }}>
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
