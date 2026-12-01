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
  - Visible on `/login`.
  - Unauthenticated users see every tab ("Eventos", "Crews", "Comunidades" and "Ingresar" in place of "Perfil"). "Crews" (`/match`) and "Comunidades" render `AccountRequiredScreen` (full screen, no scroll) asking to log in or create an account. "Ingresar" goes to `/login`.
- **Settings:** Added a `/settings` page accessible via gear icon on the user's profile, containing a functional logout button.
- **URLs de eventos con slug:** los links a un evento se arman con `eventPath(event, "afters" | "crews" | "live")` de `src/lib/eventPath.ts` (`/events/<slug>`, o el id si no vino `slug`). Nunca `/events/${event.id}` a mano. `GET /v1/events/:id` acepta el UUID o el slug, pero el resto de la API solo el id: en `/events/[id]` y sus subpáginas el parámetro puede ser un slug, así que las llamadas van con `event.id` o con `useEventId(param)`. Si se entra con el UUID (notificaciones, links viejos), `useCanonicalEventUrl` cambia la URL por la del slug con `history.replaceState(null, …)`; con `null`, porque si se pasa el state de Next el router no se entera.
- **Apertura con mala conexión (offline-first):**
  - `public/sw.js` (registrado por `ServiceWorkerRegister`, solo en producción) guarda una copia local: `/_next/static/*` cache-first; páginas red-primero con tope de 3,5 s y, si falla, la última copia (vence a los 7 días); imágenes/fuentes stale-while-revalidate. NO cachea la API, RSC (`_rsc`), video ni requests con `Range`. Los datos siempre vienen frescos; lo cacheado es el cascarón de la app, así que sin red se ve contenido viejo a propósito.
  - Para invalidar todas las copias tras un cambio grande, subir `CACHE_VERSION` en `public/sw.js`. `/sw.js` se sirve sin caché (ver `next.config.ts`).
  - La sesión vive en `localStorage` (no cookies): el HTML es igual para todos, por eso es seguro cachearlo. Si algún día se renderiza HTML por usuario en el servidor, hay que dejar de cachear páginas.
  - Nativo: `server.errorPath` (`native-shell/error.html`) muestra "Sin conexión" con reintento automático cuando no hay red ni copia. La app abre `https://www.estoesroot.com`. En iOS los service workers solo andan con `limitsNavigationsToAppBoundDomains` + `WKAppBoundDomains` (Info.plist), y fuera de esos dominios iOS no conecta el puente de Capacitor (push, login con Apple/Google, salud). La lista sale de `APP_BOUND_DOMAINS` en `capacitor.config.ts` (`www.estoesroot.com`, `estoesroot.com`, `root-web-app.vercel.app`); si cambia el dominio del server hay que agregarlo ahí y correr `npx cap sync`.
  - Cambios en `capacitor.config.ts` o `native-shell/` requieren `npx cap sync` y recompilar la app nativa.
- **Seguridad (nov 2026):** `next.config.ts` manda headers de seguridad (CSP mínima aplicada + CSP completa en `Report-Only`, `X-Frame-Options`, HSTS, `Permissions-Policy`). El build de producción falla si falta `NEXT_PUBLIC_BACKEND_API_URL`/`BACKEND_PUBLIC_API_URL`. La web no simula ni sincroniza pasos (solo la app nativa). En la app: `allowNavigation` limitado a dominios propios + login de Apple/Google (lo demás abre en el navegador del sistema), sin HTTP plano (`cleartext` solo local, sin `NSAllowsArbitraryLoads`) y sin respaldo de datos en Android (`allowBackup=false` + `data_extraction_rules.xml`). Los cambios nativos requieren `npx cap sync` y nuevo build.
- **Muro de comunidades (`CommunityWall` + `src/components/communities/wall/`):** los miembros publican solo texto (sin imágenes); el RRPP/equipo también publica texto, que sale como anuncio (notifica y cuenta como no leído). Me gusta, reacciones con un emoji del teclado (`src/lib/emoji.ts`, el backend valida lo mismo) y comentarios que se despliegan y contraen todos juntos por publicación. Publicaciones y comentarios los modera el backend (422 → mensaje de normas). Datos por `useCommunityWall`/`useWallComments` (`/v1/communities/{id}/wall...`). `/announcements` sigue trayendo solo anuncios.
- **Detalle de comunidad (`/communities/[id]`):** sin portada. Arriba una franja con volver + nombre + info (membresía, integrantes y eventos viven en `CommunityInfoPanel`), después las tabs. La pantalla no scrollea: scrollea el contenido de cada tab y la caja para escribir (canal y muro) queda fija abajo. Gestionar la comunidad (abrir/cerrar el chat, fijar, moderar, eventos) depende de `community.canPublish`, que el backend da solo al dueño (`pr_owner_id`), a sus managers o a un ADMIN; el rol RRPP global no alcanza.
- **iOS sin ubicación en background:** `UIBackgroundModes` lleva solo `remote-notification`. Apple rechazó el build 12 (guideline 2.5.4) por declarar `location` sin una función que necesite ubicación continua; la usábamos solo para mantener viva la app y actualizar los pasos de la Live Activity con el teléfono bloqueado. No volver a agregarla ni pedir permiso "Siempre". Los pasos en la pantalla de bloqueo se ponen al día al abrir la app. Si hace falta detectar la llegada a un evento con la app cerrada, usar region monitoring (geocerca), que no necesita ese modo.
