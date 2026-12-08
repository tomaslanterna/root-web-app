<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Root Web App - Squad Matcher

This project is the frontend for **root**, specifically focusing on the "Squad Matcher de Eventos" and KYC Verification.
The application is built with **Next.js** (App Router) and **TypeScript**.

## Project Logic & Domain Context
- **Squad Matcher:** A system to discover events and form small groups (Squads of 3-5 people) via a Swipe mechanism.
- **Matchmaking Engine:** Users swipe on events. A squad is formed when 3+ people with similar `departureZone`, `partyStyle`, and `verifiedKycOnly` match on the same event.
- **Vibe Profile:** Users have affinities (`favoriteGenres`, `departureZone`, `partyStyle`).
- **KYC Verification:** Users must verify their identity using a custom camera flow that automatically aligns, captures, and compresses images before sending them to the backend.

## UX & Design Aesthetics
- **Cinematic Experience:** UI should have a dark, cinematic gradient feel.
- **Gestures:** The Swipe Deck uses touch gestures (Swipe Left/Right, Super Swipe) and floating action buttons.
- **Fluid & Responsive:** Micro-animations (acid-lime accents) and responsive layouts are critical.
- **Native-like Camera Flows:** Web camera interactions (KYC) must feel like a native app (continuous UI transitions, specific rear/front facing modes, direct frame capture via Canvas).

## Key Files & Documentation
- `Specs.md`: Main product specifications, user flow, and architecture.
- `API_Specs.md`: Backend API definitions.
- `DB_Schema.md`: Database models.

## AI Agent Instructions
- **Architecture:** Keep UI components under `src/components/match/` or `src/components/kyc/` and pages under `src/app/match/`, `src/app/chat/`, or `src/app/kyc/`.
- **API Requests & Data Fetching (Services Architecture):** 
  - **Services:** All raw API requests must be defined as pure asynchronous functions inside domain-specific service files in `src/services/` (e.g., `transfers.ts`, `auth.ts`, `chat.ts`). Do NOT use `api.get` or `api.post` directly inside React components.
  - **Hooks:** Create and use domain-specific custom hooks in `src/hooks/` (e.g., `useTransfers.ts`, `useChat.ts`) to encapsulate state management, polling, and data fetching logic.
  - **Mutations:** Inside these hooks (or components when applicable), use the custom `useMutation` hook (`src/hooks/useMutation.ts`) wrapping the service methods. Components should only consume data and mutation triggers from custom hooks, staying completely agnostic of HTTP details.
- **Media Uploads:** Compress and convert all user-uploaded images to JPEG via HTML5 Canvas before sending them to the backend to save bandwidth and ensure format compatibility with AI models.
- **Typing:** Strictly type all components using interfaces such as `UserVibeProfile`, `EventSwipeAction`, `EventSquad`, and `SquadMember`.
- **Aesthetics:** Adhere to "Function-Driven Design", prioritize visual excellence, avoid dashboard-overuse and cliché tropes (no purple on dark, no grid backgrounds). Keep it minimal but premium.

## Recent Changes & Known Behaviors
- **Onboarding Flow:** Implemented forced profile completion for Google Auth users via `/complete-profile`. Includes real-time alias validation (`CheckUsername`).
- **Registration:** Normal registration and profile completion now require selecting a "Country" (`ISO alpha-2`).
- **Navigation (BottomNav):** 
  - Hidden completely on `/register`, `/search` and when navigating to a profile from search (`?from=search`).
  - Visible on `/login` on mobile. On desktop the floating top capsule is hidden on `/login` (the page has its own logo and a "Ver eventos sin cuenta" link; it recovers the layout's `md:pt-24` with `md:-mt-[4.5rem]`).
  - Unauthenticated users see every tab ("Eventos", "Crews", "Comunidades" and "Ingresar" in place of "Perfil"). "Crews" (`/match`) and "Comunidades" render `AccountRequiredScreen` (full screen, no scroll) asking to log in or create an account. "Ingresar" goes to `/login`.
- **Settings:** Added a `/settings` page accessible via gear icon on the user's profile, containing a functional logout button.
- **URLs de eventos con slug:** los links a un evento se arman con `eventPath(event, "afters" | "crews" | "live")` de `src/lib/eventPath.ts` (`/events/<slug>`, o el id si no vino `slug`). Nunca `/events/${event.id}` a mano. `GET /v1/events/:id` acepta el UUID o el slug, pero el resto de la API solo el id: en `/events/[id]` y sus subpáginas el parámetro puede ser un slug, así que las llamadas van con `event.id` o con `useEventId(param)`. Si se entra con el UUID (notificaciones, links viejos), `useCanonicalEventUrl` cambia la URL por la del slug con `history.replaceState(null, …)`; con `null`, porque si se pasa el state de Next el router no se entera.
- **Apertura con mala conexión (offline-first):**
  - `public/sw.js` (registrado por `ServiceWorkerRegister`, solo en producción) guarda una copia local: `/_next/static/*` cache-first; páginas red-primero: si tarda más de 3,5 s se muestra la copia solo si tiene menos de 12 h (y la descarga sigue y la actualiza), si no se espera la red; sin red, la última copia de hasta 7 días; imágenes/fuentes stale-while-revalidate. NO cachea la API, RSC (`_rsc`), video ni requests con `Range`. Los datos siempre vienen frescos; lo cacheado es el cascarón de la app, así que sin red se ve contenido viejo a propósito.
  - Para invalidar todas las copias tras un cambio grande, subir `CACHE_VERSION` en `public/sw.js`. `/sw.js` se sirve sin caché (ver `next.config.ts`).
  - Una copia vieja trae el build con el que se guardó, y Next recarga la página entera al cambiar de tab si ese build no coincide con el del servidor. Por eso con red lenta solo se usan copias de menos de 12 h (la ventana de Skew Protection de Vercel por defecto en Pro); si se sube esa ventana en Vercel se puede subir `SLOW_NETWORK_MAX_AGE_MS` a la par. Tests en `src/lib/serviceWorker.test.mjs`.
  - La sesión vive en `localStorage` (no cookies): el HTML es igual para todos, por eso es seguro cachearlo. Si algún día se renderiza HTML por usuario en el servidor, hay que dejar de cachear páginas.
  - Nativo: `server.errorPath` (`native-shell/error.html`) muestra "Sin conexión" con reintento automático cuando no hay red ni copia. La app abre `https://www.estoesroot.com`. En iOS los service workers solo andan con `limitsNavigationsToAppBoundDomains` + `WKAppBoundDomains` (Info.plist), y fuera de esos dominios iOS no conecta el puente de Capacitor (push, login con Apple/Google, salud). La lista sale de `APP_BOUND_DOMAINS` en `capacitor.config.ts` (`www.estoesroot.com`, `estoesroot.com`, `root-web-app.vercel.app`); si cambia el dominio del server hay que agregarlo ahí y correr `npx cap sync`.
  - Cambios en `capacitor.config.ts` o `native-shell/` requieren `npx cap sync` y recompilar la app nativa.
- **Seguridad (nov 2026):** `next.config.ts` manda headers de seguridad (CSP mínima aplicada + CSP completa en `Report-Only`, `X-Frame-Options`, HSTS, `Permissions-Policy`). El build de producción falla si falta `NEXT_PUBLIC_BACKEND_API_URL`/`BACKEND_PUBLIC_API_URL`. La web no simula ni sincroniza pasos (solo la app nativa). En la app: `allowNavigation` limitado a dominios propios + login de Apple/Google (lo demás abre en el navegador del sistema), sin HTTP plano (`cleartext` solo local, sin `NSAllowsArbitraryLoads`) y sin respaldo de datos en Android (`allowBackup=false` + `data_extraction_rules.xml`). Los cambios nativos requieren `npx cap sync` y nuevo build.
- **Carga sobre el backend en picos (una sola EC2):** no volver a bajar estos tiempos sin pensar en la carga (son miles de teléfonos a la vez en una fiesta):
  - `POST /v1/dance/sync` cada **30 s** (`DANCE_SYNC_INTERVAL_MS`); los pasos se acumulan en local (contador y Live Activity en tiempo real) y el backend suma deltas. Al volver a la app, un solo sync (visibilitychange + focus + appStateChange unificados con debounce de 1 s en `src/lib/appVisibility.ts`).
  - Ranking en vivo cada **20 s**, pausado en segundo plano; `live-status` cada 60 s + 0–10 s de azar, en segundo plano solo si hay fiesta en vivo y cada ~3 min + 0–30 s (en Android detecta la llegada al lugar con el celular en el bolsillo); los re-chequeos al inicio/fin de la fiesta llevan 0–20 s de azar.
  - WebSocket: *full jitter* (`src/lib/backoff.ts`, 0–min(30 s, 1 s·2^n), piso 500 ms), los intentos vuelven a 0 recién tras 30 s estable, `online` con 0–3 s y, tras una reconexión, cada suscriptor recibe el `ready` con 0–3 s de azar. `MatchContext` ignora un `ready` si hubo carga hace < 5 s.
  - axios: timeout de **15 s** por defecto (subidas con FormData 60 s; las que pasan el suyo lo mantienen). Sin reintentos automáticos. Un 429/503 sin código propio es "servidor saturado" (`isServerBusyError`, `retryAfterMs` y `SERVER_BUSY_MESSAGE` en `src/lib/apiErrors.ts`) y nunca cierra la sesión.
  - Push: `GET /v1/push/status` y `PUT /v1/push/devices/:id` se repiten solo si cambió token/cuenta/instalación o pasaron 24 h (`src/lib/pushRegistration.ts`); logout, desactivar o quedar sin sesión borran ese caché.
- **Muro de comunidades (`CommunityWall` + `src/components/communities/wall/`):** los miembros publican solo texto (sin imágenes); el RRPP/equipo también publica texto, que sale como anuncio (notifica y cuenta como no leído). Me gusta, reacciones con un emoji del teclado (`src/lib/emoji.ts`, el backend valida lo mismo) y comentarios que se despliegan y contraen todos juntos por publicación. Publicaciones y comentarios los modera el backend (422 → mensaje de normas). Datos por `useCommunityWall`/`useWallComments` (`/v1/communities/{id}/wall...`). `/announcements` sigue trayendo solo anuncios.
- **Detalle de comunidad (`/communities/[id]`):** sin portada. Arriba una franja con volver + nombre + info (membresía, integrantes y eventos viven en `CommunityInfoPanel`), después las tabs. La pantalla no scrollea: scrollea el contenido de cada tab y la caja para escribir (canal y muro) queda fija abajo. Gestionar la comunidad (abrir/cerrar el chat, fijar, moderar, eventos) depende de `community.canPublish`, que el backend da solo al dueño (`pr_owner_id`), a sus managers o a un ADMIN; el rol RRPP global no alcanza.
- **iOS sin ubicación en background:** `UIBackgroundModes` lleva solo `remote-notification`. Apple rechazó el build 12 (guideline 2.5.4) por declarar `location` sin una función que necesite ubicación continua; la usábamos solo para mantener viva la app y actualizar los pasos de la Live Activity con el teléfono bloqueado. No volver a agregarla ni pedir permiso "Siempre". El texto `NSLocationAlwaysAndWhenInUseUsageDescription` sí tiene que quedar en `Info.plist`: `@capacitor/geolocation` (vía `ion-ios-geolocation`) referencia `requestAlwaysAuthorization` y sin ese texto App Store Connect avisa ITMS-90683, aunque la app nunca pida ese permiso. Los pasos en la pantalla de bloqueo se ponen al día al abrir la app. Si hace falta detectar la llegada a un evento con la app cerrada, usar region monitoring (geocerca), que no necesita ese modo.
- **Avisos de solicitudes de seguimiento (perfil privado):** `social.follow_request` abre `/settings/follow-requests` (ícono `UserCheck`) y `social.follow_accepted` abre el perfil de quien aceptó (`data.username`, ícono `LockOpen`); el texto lo arma el backend. La fila "Solicitudes de seguimiento" de Ajustes muestra cuántas esperan respuesta con `pendingFollowRequests` del resumen de `GET /v1/notifications` (`usePendingFollowRequestCount`, store en `src/lib/followRequestCount.ts`); aceptar/rechazar lo baja al instante y el centro de notificaciones lo actualiza al cargar. Con un backend viejo que no manda el dato la fila queda sin contador. Tests: `src/lib/followRequestCount.test.mjs` y `src/services/notifications.test.mjs`.
- **Permisos de la fiesta al primer inicio (app nativa):** ubicación, actividad física (Motion & Fitness en iOS, `ACTIVITY_RECOGNITION` en Android 10+) y salud (HealthKit / Health Connect, solo lectura de pasos) se piden con `PermissionsPrompt`. Es una hoja que explica para qué es cada uno y, con "Continuar", pide de a uno los que falten.
  - **Orden y cuándo sale:** la monta `InterestsPrompt` después de Términos e intereses, así nunca hay dos hojas a la vez. Sale una sola vez por instalación (`localStorage` `root_permissions_prompt_v1`) y solo si falta responder alguno.
  - **Sin "Ahora no":** Apple (5.1.1) rechaza pantallas previas que dejan saltear el pedido; se niega en el diálogo del sistema.
  - **Código:** lógica pura y tests en `src/lib/permissionsPrompt.ts` (`.test.mjs`); plugins en `src/lib/nativePermissions.ts`; estado en `useAppPermissions`.
  - **Ubicación:** `DanceContext` no la pide más al abrir. En nativo solo llama a `getCurrentPosition` si ya está concedida, porque si no el plugin pedía el permiso sin explicación. Siempre "Cuando se usa la app".
  - **Salud en la fiesta:** `usePedometer.startTracking` la pide solo si nunca se pasó por la hoja; antes Health Connect se abría en cada fiesta.
  - **Si se niega:** `LiveEventBanner` muestra un aviso solo por ubicación y actividad física; Salud es un respaldo y no se insiste. El botón "Activar" vuelve a preguntar si el sistema lo deja o abre Ajustes de root (iOS). En Android, ubicación y actividad negadas del todo solo se activan a mano desde Ajustes.
  - **iOS:** Motion no tiene API propia. `NativePedometerPlugin` (`ios/App/App/SceneDelegate.swift`) suma `checkMotionPermission`, `requestMotionPermission` (consulta 1 minuto al podómetro para que salga el diálogo) y `openAppSettings`. Requieren `npx cap sync` y un build nuevo. En builds viejos esos métodos no existen: la fila de actividad física no aparece y Motion se sigue pidiendo en la fiesta.
  - **Android:** `ACTIVITY_RECOGNITION` usa `checkPermissions`/`requestPermissions` del `Plugin` base de Capacitor (alias `activity` de `RootLiveActivityPlugin`), sin cambios nativos.
  - **Health Connect (Android):** en la hoja, Salud se llama "Health Connect" y avisa que se abre esa pantalla para activar Pasos. Si falta instalar o actualizar la app (capgo `isAvailable` con "needs an update", típico de Android 13 o anterior), el estado es `install`. En ese caso no se pide: la hoja muestra un aviso con "Instalar Health Connect", que abre Play Store. La marca guarda qué permisos se pidieron (JSON; `"done"` de la primera versión cuenta como todos). Así, si después se instala Health Connect, se pide una vez en la fiesta.
