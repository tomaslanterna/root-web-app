import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
const isDev = process.env.NODE_ENV === "development";

// La URL del backend es obligatoria al compilar para producción: antes caía en silencio a una IP de la red local
// (http://192.168.1.9:8080) y la app quedaba rota sin ningún error visible.
const backendUrl = process.env.NEXT_PUBLIC_BACKEND_API_URL || process.env.BACKEND_PUBLIC_API_URL || "";
if (isProduction && !backendUrl) {
  throw new Error(
    "Falta NEXT_PUBLIC_BACKEND_API_URL (o BACKEND_PUBLIC_API_URL): definila antes de compilar para producción.",
  );
}

// Origen del backend (https y wss) para la política de contenido.
function backendOrigins(raw: string): string[] {
  try {
    const url = new URL(raw);
    const ws = url.protocol === "https:" ? "wss:" : "ws:";
    return [url.origin, `${ws}//${url.host}`];
  } catch {
    return [];
  }
}

// Política de contenido completa, aplicada (aprobado por Emil el 30/11/2026). Lo que bloquea también se avisa en
// POST /api/csp-report, que lo deja en los logs de Vercel (buscar "[csp]").
// Salida de emergencia, sin tocar código: CSP_MODE=report-only en Vercel y redeploy la pasa a "solo reporte" (avisa
// pero no bloquea). Inventario de terceros (revisado en el código): login de Google (accounts.google.com) y de
// Apple (appleid.cdn-apple.com / appleid.apple.com), el backend (https + wss) e imágenes/videos por https.
// El service worker (/sw.js) solo intercepta pedidos del mismo origen, así que no necesita el CDN en connect-src.
const cspMode = process.env.CSP_MODE === "report-only" ? "report-only" : "enforce";
// La barra de comentarios de Vercel solo existe en los deploys de Preview.
const vercelLive = process.env.VERCEL_ENV === "preview" ? " https://vercel.live" : "";
const cspReportPath = "/api/csp-report";
// Vercel Web Analytics carga su script de /_vercel/insights/ (mismo origen, ya cubierto por 'self'). Solo en
// desarrollo usa la versión de depuración de este CDN, que no se habilita en producción.
const vercelAnalyticsDev = isDev ? " https://va.vercel-scripts.com" : "";

const fullCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://accounts.google.com https://appleid.cdn-apple.com${vercelLive}${vercelAnalyticsDev}`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  `connect-src 'self' ${[...backendOrigins(backendUrl), "https://accounts.google.com", "https://appleid.apple.com"].join(" ")}${vercelLive}${isDev ? " ws: http:" : ""}`,
  `frame-src https://accounts.google.com https://appleid.apple.com${vercelLive}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://appleid.apple.com https://accounts.google.com",
  "frame-ancestors 'none'",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
  `report-uri ${cspReportPath}`,
  "report-to csp",
].join("; ");

// Esto se aplica siempre: no rompe nada y frena el clickjacking (iframes ajenos), <base> y plugins.
const minimalCsp = ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'"].join("; ");

const cspHeaders =
  cspMode === "enforce"
    ? [{ key: "Content-Security-Policy", value: fullCsp }]
    : [
        { key: "Content-Security-Policy", value: minimalCsp },
        { key: "Content-Security-Policy-Report-Only", value: fullCsp },
      ];

const securityHeaders = [
  ...cspHeaders,
  { key: "Reporting-Endpoints", value: `csp="${cspReportPath}"` },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Cámara (KYC), ubicación (asistencia) y sensores de movimiento (pasos) solo en el propio sitio.
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), microphone=(), payment=(), usb=(), browsing-topics=()",
  },
  // HSTS solo en producción (en desarrollo se usa http://localhost).
  ...(isProduction ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : []),
];

// Hosts de imágenes de desarrollo (backend local): no se habilitan en producción.
const devImageHosts = isProduction
  ? []
  : [
      { protocol: "http" as const, hostname: "localhost" },
      { protocol: "http" as const, hostname: "127.0.0.1" },
      { protocol: "http" as const, hostname: "192.168.*.*" },
    ];

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Transiciones entre pantallas con el View Transitions API (ver <ViewTransition> en app/layout.tsx).
  experimental: {
    viewTransition: true,
    // Reusar por 60 s las pantallas dinámicas ya abiertas (detalle de evento, crew, comunidad) en vez de volver a
    // pedírselas al servidor. Es seguro porque el servidor no arma nada por usuario: las pantallas traen sus datos
    // desde el cliente (la sesión vive en localStorage). Las pestañas se precargan enteras (`prefetch` en BottomNav)
    // y esas usan el tiempo `static`.
    staleTimes: {
      dynamic: 60,
      // Pestañas precargadas (prefetch en BottomNav) y pantallas estáticas: 1 h en vez de 5 min. Pasados los 5 min,
      // tocar una pestaña esperaba al servidor antes de cambiar, y en iOS, al volver a la app, esa primera conexión
      // suele estar muerta: la pestaña se quedaba trabada o recargaba la página entera (dic 2026).
      static: 3600,
    },
  },
  env: {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    BACKEND_PUBLIC_API_URL: process.env.BACKEND_PUBLIC_API_URL,
  },
  // Reventa de entradas: por ahora solo ADMIN (lo controla TransfersGate en /transfers, ver src/lib/transfersAccess.ts).
  // Con NEXT_PUBLIC_TRANSFERS_ENABLED=false/0/no/off no la ve nadie y /transfers redirige a /events. Cambia con redeploy.
  async redirects() {
    // "/" va a "/events" con un 307 antes de mandar HTML. Con cacheComponents, el redirect() de src/app/page.tsx
    // se prerenderiza como una página con meta refresh: la app abría "/", mostraba el splash un instante y lo
    // perdía en la recarga hacia /events.
    const home = { source: "/", destination: "/events", permanent: false };
    const transfersFlag = (process.env.NEXT_PUBLIC_TRANSFERS_ENABLED ?? "").trim().toLowerCase();
    if (!["false", "0", "no", "off"].includes(transfersFlag)) return [home];
    return [
      home,
      { source: "/transfers", destination: "/events", permanent: false },
      { source: "/transfers/:path*", destination: "/events", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // El service worker nunca se cachea: así las versiones nuevas llegan al instante.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  allowedDevOrigins: isDev ? ["192.168.1.9", "http://192.168.1.9:3000"] : [],
  images: {
    formats: ["image/webp", "image/avif"],
    minimumCacheTTL: 2592000,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512],
    remotePatterns: [
      ...devImageHosts,
      // Dominio ajeno heredado: se deja solo por HTTPS hasta confirmar que ninguna imagen guardada en la base lo
      // usa (si se quita y hay una, next/image corta la página). Pendiente de revisar y borrar.
      {
        protocol: "https",
        hostname: "perito-app-service.com",
      },
      {
        protocol: "https",
        hostname: "**.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "**.cloudfront.net",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "**.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "i.pravatar.cc",
      },
      {
        protocol: "https",
        hostname: "passline.com",
      },
      {
        protocol: "https",
        hostname: "**.passline.com",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
    ],
  },
};

export default nextConfig;
