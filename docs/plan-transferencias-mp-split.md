# Plan: transferencias con Mercado Pago Split (Uruguay)

18/12/2026. Plan de trabajo para que las transferencias de entradas cobren **a nombre del vendedor** con el Split 1:1 de Mercado Pago y root se lleve solo su comisión. El análisis (pasarelas, costos, legal) está en [`pasarela-transferencias.md`](pasarela-transferencias.md).

## Objetivo

Un piloto en Uruguay, prendido solo para testers y después para los eventos de 1–2 productoras aliadas, donde:

- El vendedor conecta su cuenta de Mercado Pago y publica una entrada a un precio que no supera el de la tanda.
- El comprador paga en el checkout de Mercado Pago. La plata va a la cuenta del vendedor y la comisión de root a la de root, en el mismo pago.
- root **nunca** recibe el precio de la entrada ni le paga a nadie.
- Si el vendedor no entrega o hay una disputa que gana el comprador, root reembolsa por API desde la cuenta del vendedor.

**Listo** = todos los casos de la [lista de pruebas](#4-pruebas-en-sandbox) pasan en sandbox y con cuentas reales de prueba, con los interruptores apagados para el resto.

## Reglas para todo el trabajo

- Todo va detrás de `TRANSFERS_ENABLED` (backend) y `NEXT_PUBLIC_TRANSFERS_ENABLED` (web). **Por ahora solo la ven los ADMIN** (valor sin definir o `admin`; `true` abre a todos, `off` la apaga). Hecho en la rama `feature/transferencias-mp-split` de los dos repos.
- Ningún camino de código cobra con el token de root. El cobro de hoy (`MERCADOPAGO_ACCESS_TOKEN` en `CreatePaymentPreference`) se borra, no queda de respaldo.
- Sin saldos de usuario ni pagos de root a vendedores.
- Cada PR con sus tests (tabla de transiciones, adaptador MP con `httptest`, cálculos de comisión).
- PRs chicos, en el orden de abajo; backend y web pueden avanzar en paralelo.

---

## 0. Antes y en paralelo: lo que no es código

Lo hace el equipo, no bloquea empezar a programar, **sí bloquea el piloto**.

| # | Tarea | Quién | Bloquea |
|---|---|---|---|
| N1 | Abogado: art. 360 nº 3 CP, D.2798 Montevideo, si el split deja a root fuera del registro PSPC del BCU, términos nuevos | Fundadores + abogado | Piloto |
| N2 | Contador: IVA/IRAE de la comisión, cómo emitir el CFE de la comisión | Fundadores + contador | Piloto |
| N3 | Cuenta empresa de Mercado Pago Uruguay (RUT, representante) | Fundadores | B3 en sandbox real |
| N4 | Aplicación de **marketplace** en Mercado Pago Developers: `client_id`, `client_secret`, URL de retorno, cuentas de prueba (hasta 15) | Fundadores (con quien programa) | B3/B4 en sandbox real |
| N5 | Preguntas por escrito a Mercado Pago: reventa/cesión en sus políticas, plazo de liberación del vendedor en el split, reembolso con dinero no liberado, Abitab/RedPagos en split, reparto de comisiones | Fundadores | Piloto |
| N6 | 1–2 productoras que autoricen la cesión en sus eventos | Fundadores | Piloto |
| N7 | Decisiones de producto (ver [§6](#6-decisiones-que-faltan)) | Fundadores | B5, B6, W4 |

Mientras no estén N3/N4, el adaptador se programa y prueba contra un servidor falso (`httptest`).

---

## 1. Preparación (se puede hacer ya, sin riesgo)

Con la feature apagada; arregla lo que hoy está mal aunque la feature nunca salga.

**Estado (18/12/2026):** P1, P2 y P3 hechos en `feature/transferencias-mp-split` de los dos repos, sin commitear. P1 no frena el arranque del backend (es un aviso en el log): sin el secreto, pagos y webhook quedan rechazados. P3 necesita builds nuevos de iOS y Android para que el plugin exista en la app.

| PR | Repo | Qué | Tamaño |
|---|---|---|---|
| P1 | backend | `MERCADOPAGO_WEBHOOK_SECRET` obligatorio si `TRANSFERS_ENABLED=true` (no arranca sin él, como `JWT_SECRET`). Sin secreto, el webhook responde 401. | S |
| P2 | web | Sacar el `DEBUG TEMPORAL` de `/transfers/[id]`. Tipos `Transfer`/`TransferStatus` en `src/services/transfers.ts` en vez de `any`. El `api.post` de la página pasa a `payTransfer` en el service y a una mutación en `useTransfers`. | S |
| P3 | web + nativo | Sumar `@capacitor/browser` y un helper `openExternalUrl(url)` (navegador del sistema en la app, pestaña nueva en la web). `npx cap sync`. **Va en el próximo build de iOS y Android aunque no se use todavía**, así cuando llegue el piloto la app de las tiendas ya lo tiene. | S |

---

## 2. Backend (Go, `root-backend-service`)

Orden con dependencias. Tamaños: S ≤ 1 día, M 2–3 días, L 4–5 días.

### B1. Modelo y estados — M

- Migración nueva (`ADD COLUMN IF NOT EXISTS`, como las demás):
  - `transfers`: `currency`, `face_value`, `ticket_tier_id`, `service_fee`, `marketplace_fee`, `delivery_method` (`nominal` | `file`), `ticketera`, `proof_file_key`, `reserved_until`, `delivery_due_at`, `auto_complete_at`, `seller_account_id`.
  - `payment_accounts`: `id`, `user_id`, `provider`, `provider_user_id`, `country`, `access_token_enc`, `refresh_token_enc`, `expires_at`, `status` (`active` | `expired` | `revoked`), `live_mode`, fechas. Único por `(user_id, provider)` y por `(provider, provider_user_id)`.
  - `payments`: `transfer_id`, `provider`, `provider_payment_id` UNIQUE, `status`, `amount`, `currency`, `provider_fee`, `marketplace_fee`, `raw` JSONB, fechas.
  - `refunds`: `payment_id`, `provider_refund_id` UNIQUE, `amount`, `reason`, `requested_by`, `status`, fechas.
  - `payment_webhook_events`: `provider`, `topic`, `resource_id`, `received_at`, `processed_at`, `error`; único por `(provider, topic, resource_id, action)`.
  - `transfer_disputes`: `transfer_id`, `opened_by`, `reason`, `evidence` (claves S3), `seller_reply`, `resolution`, `resolved_by`, plazos.
- Estados en `domain/transfer.go`: `AVAILABLE → RESERVED → PAYMENT_PENDING → PAID → TICKET_SENT → COMPLETED`, más `DISPUTED`, `REFUNDED`, `CHARGEBACK`, `CANCELLED`. `NEGOTIATING` se reemplaza por `RESERVED` (las 3 transferencias de prueba que hoy están en ese estado se cancelan en la migración).
- `TransferStatusChangeAllowed` y `PayableTransferStatuses`: **ya no se puede pagar después de `TICKET_SENT`**; `PAID`, `REFUNDED` y `CHARGEBACK` solo los pone el sistema. Tests de la tabla completa.

### B2. Cifrado de tokens — S

- Paquete chico (AES-256-GCM) con la clave en `PAYMENT_TOKENS_KEY` (secrets del EC2, nunca en la base ni en git). Versión de clave en el texto cifrado para poder rotarla.
- El backend no arranca con transferencias prendidas si falta la clave.

### B3. Adaptador de Mercado Pago — L

- Puerto `PaymentProvider` en `internal/core/ports`: `AuthorizeURL(state)`, `ExchangeCode(code)`, `RefreshToken(refresh)`, `CreateCheckout(sellerToken, input)`, `GetPayment(sellerToken, id)`, `Refund(sellerToken, paymentID, amount, idempotencyKey)`.
- Adaptador en `internal/adapters/payments/mercadopago/`: todo el HTTP que hoy está en `transfer_service.go` se muda acá. Timeouts, errores tipados, `X-Idempotency-Key` en cobros y reembolsos.
- Tests con `httptest` para cada llamada (éxito, 4xx, 5xx, timeout).

### B4. Conectar la cuenta del vendedor — M (depende de B1–B3)

- `GET /v1/payments/mercadopago/connect` → URL de autorización con `state` firmado (usuario + vencimiento 10 min) y PKCE.
- `GET /v1/payments/mercadopago/callback` (sin sesión, valida `state`) → canjea el `code`, guarda la cuenta cifrada y redirige a la app (`https://www.estoesroot.com/transfers/sell?mp=connected`, que abre la app por deep link).
- `GET /v1/payments/mercadopago/account` (estado) y `DELETE` (desconectar: marca `revoked`; no se puede con transferencias en curso).
- Requiere KYC de root aprobado.

### B5. Publicar con reglas — M (depende de B1, B4)

- `POST /v1/transfers` pide: evento, tanda, precio, ticketera, tipo de entrega, comprobante (clave S3 subida con URL firmada).
- Valida en el servidor: KYC, cuenta MP activa, **precio ≤ precio de la tanda**, moneda de la tanda (`UYU`/`USD`), evento futuro, evento de Uruguay, tope de publicaciones por persona y evento.
- Guarda `face_value`, `currency` y calcula el cargo (`service_fee`) con el % decidido (N7).

### B6. Comprar y cobrar a nombre del vendedor — L (depende de B3, B5)

- `POST /v1/transfers/{id}/reserve` (reemplaza `start-deal`): KYC del comprador, `UPDATE` condicional `AVAILABLE → RESERVED` con `reserved_until = now + 15 min`. Abre el chat como hoy.
- `POST /v1/transfers/{id}/pay`: crea el checkout **con el token del vendedor**:
  - `items`: precio original + cargo de servicio, en la moneda de la transferencia.
  - `marketplace_fee` = cargo − comisión estimada de MP (función pura con tests; la comisión real se guarda al confirmar el pago y la conciliación marca diferencias).
  - `external_reference` = id de la transferencia, `notification_url`, `back_urls` a `/transfers/{id}`, `expiration_date_to` = `reserved_until`, `X-Idempotency-Key` = transferencia + intento.
  - Si el token del vendedor venció, se renueva antes; si no se puede, error claro y la transferencia vuelve a `AVAILABLE`.
- Se borra el cobro con el token de root y `currency_id: "ARS"`.

### B7. Webhook v2 — M (depende de B3, B6)

- Valida `x-signature` siempre (P1).
- Inserta en `payment_webhook_events` (si ya estaba, 200 y listo) y responde 200 enseguida; el procesamiento va aparte (goroutine con cola en memoria + reintento por el trabajo de B9).
- Busca la cuenta por `user_id` de la notificación, consulta el pago con el token de ese vendedor y verifica que `external_reference`, monto y moneda coincidan con la transferencia.
- `approved` → `PAID` (+ guarda `payments`); `pending`/`in_process` → `PAYMENT_PENDING` (Abitab/RedPagos); `rejected`/`cancelled` → vuelve a `AVAILABLE`; `refunded` → `REFUNDED`; `charged_back` → `CHARGEBACK`.
- Pago aprobado sobre una transferencia que ya no estaba reservada para ese comprador (llegó tarde): reembolso automático.

### B8. Entrega, confirmación y reembolsos — M (depende de B7)

- Vendedor: `TICKET_SENT` con la entrega (archivo por URL firmada o "transferida en la ticketera"); fija `auto_complete_at` = fin del evento + 24 h.
- Comprador: "La recibí / Entré bien" → `COMPLETED`; o abre disputa → `DISPUTED` (B10).
- Servicio de reembolso: llama a `Refund` con el token del vendedor, guarda `refunds`, pasa a `REFUNDED` y avisa a los dos. Idempotente.

### B9. Trabajos programados — M (depende de B6–B8)

En `cmd/api/main.go`, con el mismo patrón de tickers que ya existe:

- Cada 1 min: reservas vencidas → `AVAILABLE`.
- Cada 5 min: no entregó a tiempo (`delivery_due_at`) → reembolso automático.
- Cada 15 min: `auto_complete_at` vencido sin disputa → `COMPLETED`.
- Cada hora: tokens que vencen en < 15 días → renovar; si falla, `expired` y aviso al vendedor.
- Cada hora: eventos de webhook sin procesar → reintentar.
- Diario: conciliación (pagos de MP por `external_reference` vs. `payments`), con log de alerta ante diferencias.

### B10. Disputas — M (depende de B8)

- Comprador: `POST /v1/transfers/{id}/dispute` con motivo y evidencia (antes de evento + 24 h).
- Vendedor: `POST /v1/transfers/{id}/dispute/reply` (48 h).
- `ADMIN`: `GET /v1/admin/transfers/disputes`, `POST /v1/admin/transfers/{id}/resolve` (`refund` | `release`), que deja registro de quién y por qué.

### B11. Avisos — S

Textos reales para `transfer.*` (reservada, pagada, entregá la entrada, entrada enviada, reembolsada, disputa abierta/resuelta). Hoy dice "cambió a PAID".

---

## 3. Web y app (Next.js + Capacitor, `root-web-app`)

### W1. Service y hook — S (depende de P2; contra el contrato de B4–B10)

`src/services/transfers.ts`: `connectMercadoPago`, `getPaymentAccount`, `disconnectMercadoPago`, `createTransfer`, `reserveTransfer`, `payTransfer`, `markTicketSent`, `confirmReceived`, `openDispute`, `replyDispute`. Hooks en `useTransfers` con `useMutation`. Tipos de `PaymentBreakdown` y estados.

### W2. Conectar Mercado Pago — M (depende de P3, B4)

- Fila en Ajustes ("Mercado Pago: conectado / conectar") y paso dentro de "Vender".
- Abre la URL de autorización con `openExternalUrl`; la vuelta llega por deep link (`appUrlOpen` en `CapacitorSetup`) a `/transfers/sell?mp=connected`, que vuelve a consultar el estado al backend.

### W3. Vender — L (depende de W1, B5)

Pasos: KYC (si falta, a `/kyc`) → Mercado Pago (W2) → evento → tanda (muestra el precio tope) → precio → ticketera y tipo de entrega → comprobante (foto o PDF; las fotos pasan por canvas a JPEG como el resto de las subidas) → resumen ("vas a recibir X").

### W4. Comprar — M (depende de W1, B6)

- Desglose: entrada + cargo de servicio = total, en la moneda del evento. Reglas: plazo de entrega, cómo se reembolsa, regla de la ticketera.
- "Comprar" reserva, muestra el contador de 15 min y abre el checkout con `openExternalUrl` (nada de `window.location.href`, Mercado Pago no deja pagar dentro de un WebView).
- Al volver: "Confirmando pago…" consultando `GET /v1/transfers/{id}` cada pocos segundos; no se confía en `?status=` de la URL.

### W5. Después del pago — M (depende de W1, B8, B10)

Pantalla de la transferencia por estado: instrucciones de entrega para el vendedor, "La recibí / Entré bien" para el comprador, abrir y responder disputa con evidencia, estado del reembolso.

### W6. Panel de disputas — S (depende de B10)

`/settings/transfer-disputes`, visible solo con rol `ADMIN`: lista, chat, evidencia de los dos y botones "Reembolsar" / "Liberar" con motivo.

### W7. Textos y medición — S

Términos (§5) con lo que diga el abogado, pantalla de ayuda con las reglas, eventos `transfer_*` del Tracking Plan, y la sección de transferencias en `AGENTS.md`.

**Hecho (dic 2026):** ayuda en `/transfers/help` (link desde el listado y el detalle), textos viejos corregidos (que root retenía la plata, "conversación cifrada", la calificación ★ 5.0 inventada) y la sección en `AGENTS.md`. **Falta:** los términos (§5 de `/terms`), cuando esté el texto del abogado; y los eventos, que esperan al SDK de analítica del `Tracking_Plan.md` (hoy solo hay page views de Vercel).

**Eventos `transfer_*`** (convención del Tracking Plan: `objeto_acción` en pasado, `snake_case`, sin datos personales ni texto libre; ids sí). Los hechos del servidor (reembolsos, contracargos, cierre automático, conciliación) se miden desde la base, no desde la app.

| Evento | Cuándo (archivo) | Propiedades |
|---|---|---|
| `transfer_sell_started` | Se abre `/transfers/sell` (`sell/page.tsx`) | `entry: "list" \| "event" \| "direct"`, `payment_account_state` |
| `payment_account_connect_started` | "Conectar Mercado Pago" (`MercadoPagoConnectCard`) | `reconnect: boolean` |
| `payment_account_connect_returned` | Vuelta con `?mp=` (`sell/page.tsx`) | `outcome: connected \| denied \| expired \| taken \| error` |
| `transfer_published` | Publicación aceptada (`SellTicketForm`) | `transfer_id`, `event_id`, `currency`, `delivery_method`, `ticketera`, `price_ratio` (precio / lo que salió, en décimos) |
| `transfer_publish_failed` | Error al publicar (`SellTicketForm`) | `error_code` (el código del backend, no el mensaje) |
| `transfer_viewed` | Se abre `/transfers/{id}` | `transfer_id`, `role`, `status` |
| `transfer_reserved` | "Comprar" reserva (`TransferBuyPanel`) | `transfer_id` |
| `transfer_checkout_opened` | Se abre el checkout (`TransferBuyPanel`) | `transfer_id`, `currency` |
| `transfer_checkout_returned` | Vuelta con `?status=` (`transfers/[id]`) | `transfer_id`, `checkout_return` |
| `transfer_payment_confirmed` | El comprador ve PAID después de confirmar | `transfer_id`, `seconds_waiting` |
| `transfer_delivered` | "Marcar como entregada" (`TransferAfterPayPanel`) | `transfer_id`, `delivery_method`, `with_file` |
| `transfer_confirmed` | "Entré bien" | `transfer_id` |
| `transfer_dispute_opened` / `transfer_dispute_replied` | Reclamo y respuesta | `transfer_id`, `files_count` |
| `transfer_dispute_resolved` | Panel de ADMIN | `transfer_id`, `resolution` |

Embudos: venta `transfer_sell_started → payment_account_connect_returned(connected) → transfer_published → transfer_delivered`; compra `transfer_viewed(viewer) → transfer_reserved → transfer_checkout_opened → transfer_payment_confirmed → transfer_confirmed`.

---

## 4. Pruebas en sandbox

Con las cuentas de prueba de N4 (una de root, varias de vendedores y compradores), de punta a punta: (paso a paso, variables y consultas en `pruebas-sandbox-transferencias.md`)

1. Vendedor conecta MP, desconecta, vuelve a conectar.
2. Publica a precio mayor que la tanda → rechazado. A precio igual → publicada.
3. Comprador sin KYC no puede reservar. Dos compradores a la vez: solo uno reserva.
4. Paga con tarjeta aprobada → la plata aparece en la cuenta de prueba del vendedor y la comisión en la de root (**en la de root no aparece el precio de la entrada**).
5. Tarjeta rechazada → vuelve a `AVAILABLE`.
6. Pago en efectivo pendiente que vence → vuelve a `AVAILABLE`.
7. Reserva vencida sin pagar → `AVAILABLE`; pago que llega tarde → reembolso automático.
8. Webhook repetido 3 veces → un solo cambio de estado. Webhook con firma mala → 401.
9. Vendedor no entrega a tiempo → reembolso automático, sale de la cuenta del vendedor.
10. Comprador confirma → `COMPLETED`. No confirma → se completa solo a evento + 24 h.
11. Disputa → ADMIN reembolsa / libera.
12. Token del vendedor vencido → se renueva solo al cobrar.
13. Checkout desde iPhone y Android (navegador del sistema y vuelta a la app) y desde la web.
14. Conciliación sin diferencias después de todo lo anterior.

---

## 5. Lanzamiento

1. **ADMIN:** con el modo `admin` (el de ahora) solo el equipo con rol ADMIN la ve, con plata real y montos chicos entre ustedes.
2. **Piloto:** prendido para los eventos de las productoras aliadas (N6), con KYC obligatorio.
3. Revisar a las 2–4 semanas: transferencias, conversión, disputas, contracargos, reembolsos que fallaron, diferencias de conciliación, si el cargo cubre la comisión de MP.
4. Recién ahí decidir abrirlo a todos los eventos de Uruguay. Argentina es otro plan (cuenta MP argentina o alianza con Venti).

## Calendario aproximado

Una persona en backend y otra en web, en paralelo con la etapa 0:

| Semana | Backend | Web / app |
|---|---|---|
| 1 | P1, B1, B2 | P2, P3 (entra en el próximo build) |
| 2 | B3, B4 | W1, W2 |
| 3 | B5, B6 | W3, W4 |
| 4 | B7, B8, B9 | W5 |
| 5 | B10, B11, pruebas de §4 | W6, W7, pruebas de §4 |
| 6 | Testers en producción | Testers en producción |

Con una sola persona para todo, el doble. El piloto empieza cuando estén N1–N6, no antes, aunque el código esté listo.

## 6. Decisiones que faltan

1. **Cargo de servicio:** % al comprador (el modelo da que hace falta ≥ 15 %), o 10 % comprador + 5 % vendedor.
2. **Plazo de liberación recomendado al vendedor:** 21 días (más barato y cubre la ventana de disputa) — depende de la respuesta de MP (N5).
3. **Plazos:** reserva (15 min), entrega (24 h o hasta 6 h antes del evento), confirmación (evento + 24 h), respuesta del vendedor a una disputa (48 h).
4. **Ticketeras y tipos de entrega** que se aceptan en el piloto.
5. **Quién resuelve disputas** y en cuánto tiempo.
6. **Qué pasa si el vendedor ya retiró la plata** y hay que reembolsar: root cubre y bloquea al vendedor, o no.

## Riesgos

| Riesgo | Qué hacemos |
|---|---|
| El abogado dice que la cesión con cargo igual es reventa prohibida | No se lanza; el código queda apagado. Lo de §1 sirve igual. |
| MP no acepta el rubro o el split no anda igual en UY | Se sabe con N5 antes de la semana 2; alternativa: preguntar a Bamboo/Plexo por modelo de subcomercios (ver análisis). |
| Vendedor retira la plata y después hay que reembolsar | Plazo de liberación de 21 días, KYC obligatorio, bloqueo y reclamo; se mide en el piloto. |
| Comisión de MP distinta de la estimada | Se guarda la real en `payments` y la conciliación muestra la diferencia; se ajusta el cálculo. |
| Builds viejos de la app sin `@capacitor/browser` | P3 va en el próximo build; en builds viejos "Comprar" pide actualizar la app. |
