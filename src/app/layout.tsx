import React from "react";
import type { Metadata } from "next";
import { Archivo, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
// Los estilos del detalle de un evento van con la app desde el arranque: si llegan recién al tocar un evento, React
// espera a que carguen y mientras muestra el esqueleto (loading.tsx) en lugar del afiche (23/12, Mathi).
import "@/components/events/detail/event-detail.css";
import { BottomNav } from "@/components/ui/BottomNav";
import { ThemeProvider } from "@/context/ThemeContext";
import { MatchProvider } from "@/context/MatchContext";
import { AuthProvider } from "@/context/AuthContext";
import { KycGateProvider } from "@/context/KycGateContext";
import { ChatRealtimeProvider } from "@/context/ChatRealtimeContext";
import { PushNotificationsProvider } from "@/context/PushNotificationsContext";
import { DanceProvider } from "@/context/DanceContext";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { Analytics } from "@vercel/analytics/next";
import { CapacitorSetup } from "@/components/CapacitorSetup";
import { ContentProtection } from "@/components/ContentProtection";
import { TermsAcceptanceSheet } from "@/components/TermsAcceptanceSheet";
import { ReviewReminder } from "@/components/profile/ReviewReminder";
import { EventCountrySync } from "@/components/EventCountrySheet";
import { InterestsPrompt } from "@/components/InterestsPrompt";
import { AppDownloadSync } from "@/components/AppDownloadPrompt";
import { AppSplash } from "@/components/AppSplash";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { RscFetchGuard } from "@/components/RscFetchGuard";
import { CrewFinderAutoShare } from "@/components/match/finder/CrewFinderAutoShare";
import { RrppReferralSync } from "@/components/rrpp/RrppReferralSync";
import { BOOTED_INLINE_SCRIPT } from "@/lib/bootSplash";
import { GlobalPullToRefresh } from "@/components/ui/GlobalPullToRefresh";
import { PageTransition } from "@/components/PageTransition";
import { NavigationTracker } from "@/components/NavigationTracker";
import { TabSwipe } from "@/components/TabSwipe";
import { ToastHost } from "@/components/ui/ToastHost";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display de cartel: se usa expandida (wdth 125) en títulos.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "Root | Electronic Music Network",
  description: "Social network and event management for electronic music.",
};

export const viewport: import("next").Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${archivo.variable} font-sans min-h-[100dvh] bg-bg text-ink`}
        suppressHydrationWarning
      >
        {/* Antes de pintar: si la sesión ya arrancó, el splash no vuelve a salir (lib/bootSplash.ts). */}
        <script dangerouslySetInnerHTML={{ __html: BOOTED_INLINE_SCRIPT }} />
        <AppSplash />
        <ServiceWorkerRegister />
        <RscFetchGuard />
        <CapacitorSetup />
        {/* Lee el ?utm_source=qr de la campaña con window.location (sin useSearchParams): va afuera del Suspense. */}
        <AppDownloadSync />
        <ContentProtection />
        <ToastHost />
        {/* Con cacheComponents, leer la ruta (usePathname) en una pantalla con parámetros (/events/[id]) se sabe recién
            al pedirla. Varios providers y la barra la leen, así que van dentro de un Suspense: en esas rutas el HTML
            inicial es solo el splash y la app se arma en el cliente (como ya pasaba, todos los datos son del cliente);
            las rutas sin parámetros (/events, /communities, /match) siguen saliendo prerenderizadas enteras. */}
        <React.Suspense fallback={null}>
        <GoogleOAuthProvider clientId={process.env.GOOGLE_CLIENT_ID || ""} locale="es">
          <ThemeProvider>
            <AuthProvider>
              <KycGateProvider>
              <DanceProvider>
                <ReviewReminder />
                <TermsAcceptanceSheet />
                <InterestsPrompt />
                <EventCountrySync />
                <CrewFinderAutoShare />
                <RrppReferralSync />
                <PushNotificationsProvider>
                  <ChatRealtimeProvider>
                    <MatchProvider>
                      <div className="flex flex-col min-h-[100dvh] w-full bg-bg">
                        <React.Suspense fallback={null}>
                          <BottomNav />
                          <NavigationTracker />
                          <TabSwipe />
                        </React.Suspense>

                        {/* Contenedor principal con max-w-[1360px] calibrado para desktop.
                            Sin padding abajo: cada pantalla deja su propio espacio para la barra, así las que
                            entran en el viewport no scrollean. En desktop solo se reserva el lugar de la barra flotante. */}
                        <div className="flex-1 flex flex-col min-h-[100dvh] w-full pt-0 md:pt-24 bg-bg">
                          {/* Contenido principal - Ancho óptimo y simétrico en desktop */}
                          <main className="flex-1 w-full min-w-0 max-w-md md:max-w-[1360px] mx-auto px-0 sm:px-4 md:px-8 lg:px-12 shadow-2xl md:shadow-none transition-colors duration-300">
                            <PageTransition>
                              <GlobalPullToRefresh>{children}</GlobalPullToRefresh>
                            </PageTransition>
                          </main>
                        </div>
                      </div>
                    </MatchProvider>
                  </ChatRealtimeProvider>
                </PushNotificationsProvider>
              </DanceProvider>
              </KycGateProvider>
            </AuthProvider>
          </ThemeProvider>
        </GoogleOAuthProvider>
        </React.Suspense>
        {/* Vercel Web Analytics: solo page views (manda el pathname, sin query ni hash). El script sale de
            /_vercel/insights/ (mismo origen, ya permitido por la CSP) y el service worker no lo toca. */}
        <Analytics />
      </body>
    </html>
  );
}
