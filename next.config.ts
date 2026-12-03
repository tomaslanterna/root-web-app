import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transiciones entre pantallas con el View Transitions API (ver <ViewTransition> en app/layout.tsx).
  experimental: {
    viewTransition: true,
  },
  env: {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    BACKEND_PUBLIC_API_URL: process.env.BACKEND_PUBLIC_API_URL,
  },
  // Reventa de entradas apagada para el lanzamiento (ver src/lib/features.ts): la pantalla sigue en el código
  // pero no se puede abrir. Se prende con NEXT_PUBLIC_TRANSFERS_ENABLED=true y redeploy.
  async redirects() {
    if (process.env.NEXT_PUBLIC_TRANSFERS_ENABLED === "true") return [];
    return [
      { source: "/transfers", destination: "/events", permanent: false },
      { source: "/transfers/:path*", destination: "/events", permanent: false },
    ];
  },
  async headers() {
    return [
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
  allowedDevOrigins: ["192.168.1.9", "http://192.168.1.9:3000"],
  images: {
    formats: ["image/webp", "image/avif"],
    minimumCacheTTL: 2592000,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384, 512],
    remotePatterns: [
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      },
      {
        protocol: "http",
        hostname: "192.168.1.9",
      },
      {
        protocol: "http",
        hostname: "192.168.*.*",
      },
      {
        protocol: "http",
        hostname: "perito-app-service.com",
      },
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
