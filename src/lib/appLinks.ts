// App Links (Android) y Universal Links (iOS): los links https://www.estoesroot.com/... abren la app instalada en
// vez del navegador. Solo www: estoesroot.com redirige a www, y Apple y Google no siguen redirecciones al verificar.
//
// Datos que se leen del entorno (Vercel), sin tocar código:
// - ANDROID_CERT_SHA256: huellas SHA-256 del certificado de firma, separadas por coma (Play Console → Integridad de
//   la app → Firma de apps: la "clave de firma de la app" y, si se instala por fuera de Play, la de subida).
//   Sin la variable, /.well-known/assetlinks.json responde 404 y Android sigue abriendo los links en el navegador.
// - APPLE_TEAM_ID: por defecto el del proyecto de Xcode.

export const APP_ID = "com.emnetwork.root";
export const DEFAULT_APPLE_TEAM_ID = "P95GFU79VQ";

// Rutas que nunca abren la app: callbacks de login web, la API interna y la salida a la ticketera.
export const EXCLUDED_PATHS = ["/auth/*", "/api/*", "/.well-known/*", "/r/*"];

const SHA256_FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function parseFingerprints(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    let value = part.trim().toUpperCase();
    // Acepta también la huella sin ":" (64 hex), como la muestran algunas herramientas.
    if (/^[0-9A-F]{64}$/.test(value)) value = value.match(/.{2}/g)!.join(":");
    if (SHA256_FINGERPRINT.test(value)) seen.add(value);
  }
  return [...seen];
}

export function assetLinks(fingerprints: string[]) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: fingerprints },
    },
  ];
}

export function appleAppSiteAssociation(teamId: string) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${APP_ID}`],
          components: [
            ...EXCLUDED_PATHS.map((path) => ({ "/": path, exclude: true })),
            { "/": "*" },
          ],
        },
      ],
    },
  };
}
