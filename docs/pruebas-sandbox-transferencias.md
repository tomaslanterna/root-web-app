# Pruebas de transferencias en el sandbox de Mercado Pago

Guía para correr las 14 pruebas de §4 de `plan-transferencias-mp-split.md` de punta a punta, con plata de prueba. Se corre **una vez antes del lanzamiento con ADMIN** (§5 del plan) y de nuevo después de cualquier cambio grande en pagos.

> **Nunca contra la base de producción.** El backend de prueba usa una rama de Neon (copia de producción) o una base propia. Los `UPDATE` de esta guía, que adelantan relojes, van **solo** a esa base.

## 0. Antes de empezar

### 0.1 Cuentas de prueba de Mercado Pago (N4)

En [Tus integraciones](https://www.mercadopago.com.uy/developers/panel/app) → la aplicación de root → **Cuentas de prueba**, crear en **Uruguay**:

| Cuenta | Para qué |
|---|---|
| `root` | Dueña de la aplicación de prueba: cobra el cargo de servicio (`marketplace_fee`). |
| `vendedor-1`, `vendedor-2` | Conectan su cuenta y publican. |
| `comprador-1`, `comprador-2` | Pagan en el checkout (la 3 necesita dos a la vez). |

Anotar usuario y contraseña de cada una en el gestor de contraseñas del equipo, no en este repo. El checkout de prueba hay que pagarlo **con sesión de una cuenta de comprador de prueba**, nunca con una cuenta real: usar una ventana privada por persona.

Tarjetas: las de prueba de Uruguay que publica Mercado Pago en su documentación ("Tarjetas de prueba"). El **nombre del titular** decide el resultado: `APRO` aprobado, `OTHE` rechazado, `CONT` pendiente.

### 0.2 Backend de prueba

Un backend aparte (local o una instancia de staging) con la rama de B11 desplegada y la base apuntando a la rama de Neon. Variables:

| Variable | Valor para las pruebas |
|---|---|
| `TRANSFERS_ENABLED` | `admin` |
| `MERCADOPAGO_CLIENT_ID` / `MERCADOPAGO_CLIENT_SECRET` | Credenciales **de prueba** de la aplicación. |
| `MERCADOPAGO_TEST_MODE` | `true` |
| `MERCADOPAGO_REDIRECT_URI` | `https://<api de prueba>/v1/payments/mercadopago/callback`, idéntica a la cargada en la aplicación. |
| `MERCADOPAGO_WEBHOOK_SECRET` | La clave secreta de Webhooks de la aplicación (sin ella el backend arranca, pero no crea pagos ni acepta webhooks). |
| `PAYMENT_TOKENS_KEYS` | Clave de cifrado de los tokens de vendedores (ver `internal/services/secretbox`). **Una distinta a la de producción.** |
| `PUBLIC_API_URL` | URL pública del backend de prueba (https, alcanzable desde internet: Mercado Pago le manda los webhooks). |
| `FRONTEND_URL` | La web de prueba (preview de Vercel o `https://<algo>.localhost` con túnel). |
| `TRANSFERS_RESERVATION_MINUTES` | `5` (el mínimo), así la prueba 7 no espera 15 min. |
| `TRANSFERS_ALLOW_CASH` | `true` solo para la prueba 6; después volver a sacarla. |

En la aplicación de Mercado Pago, Webhooks → URL `https://<api de prueba>/v1/webhooks/mercadopago`, evento **Pagos**.

### 0.3 Web y app de prueba

- Web: preview de Vercel de la rama de W7 (encima tiene W1–W6) con `NEXT_PUBLIC_BACKEND_API_URL` del backend de prueba y `NEXT_PUBLIC_TRANSFERS_ENABLED=admin`.
- App: un build de desarrollo que abra esa web (para la prueba 13).

### 0.4 Usuarios de root

Cuatro usuarios de root en la base de prueba (uno por cuenta de MP de vendedor/comprador), con rol ADMIN y KYC hecho, salvo `comprador-2`, que arranca **sin KYC** para la prueba 3:

```sql
-- SOLO en la base de prueba
UPDATE users SET role = 'ADMIN' WHERE username IN ('<v1>', '<v2>', '<c1>', '<c2>');
UPDATE users SET is_kyc_verified = TRUE WHERE username IN ('<v1>', '<v2>', '<c1>');
```

Un evento de Uruguay que todavía no pasó, con al menos una tanda paga (ej. "General $ 1.000") y otra en dólares. Anotar su `id`.

### 0.5 Qué mirar

- **Estado:** `SELECT id, status, reserved_until, delivery_due_at, auto_complete_at FROM transfers ORDER BY created_at DESC LIMIT 5;`
- **Pagos y reembolsos:** tablas `payments` y `refunds`, y la cuenta de prueba en mercadopago.com.uy (Actividad).
- **Webhooks:** `payment_webhook_events` (una fila por notificación).
- **Trabajos programados** (log del backend, `transfers <nombre>: N`):

| Trabajo | Cada |
|---|---|
| `release expired reservations` | 1 min |
| `refund overdue deliveries`, `remind pending deliveries` | 5 min |
| `complete due transfers` | 15 min |
| `retry payment events`, `renew payment tokens`, conciliación | 1 h |

Todos corren también **al arrancar** el backend: reiniciarlo es la forma rápida de no esperar al próximo tic.

## 1. Las pruebas

Marcar cada una con fecha y quién la corrió. Si una falla, anotar el id de la transferencia y la hora (para buscar en el log).

### 1. Conectar, desconectar y volver a conectar
1. `vendedor-1` entra a Ajustes → Cobros con Mercado Pago → **Conectar** y autoriza con la cuenta de prueba.
2. Vuelve a root con "Cuenta conectada" y la fila dice conectada.
3. **Desconectar** → la fila vuelve a "Conectar". En la base, `payment_accounts.status = 'revoked'`. (Con transferencias sin cerrar no deja desconectar: por eso esta prueba va antes de publicar.)
4. Conectar otra vez → `active`, el mismo `provider_user_id`.
5. Con la cuenta de MP de `vendedor-1`, intentar conectarla desde el usuario de `vendedor-2` → vuelve con `?mp=taken` y el aviso de que esa cuenta ya está conectada a otra persona.

Conectar pide KYC (sin KYC el backend responde 403): por eso los vendedores lo tienen desde 0.4.

### 2. Tope de precio
1. `vendedor-1` → Vender → el evento → tanda "General $ 1.000".
2. Precio `1.200` → la web avisa antes de mandar. Para probar al backend, mandar `price: 1200` con curl y el token del vendedor → **422** (`price_above_face_value`).
3. Precio `1.000`, entrega "A tu nombre en la ticketera", ticketera y comprobante → **Publicada**, se abre el detalle con "Esperando a quien compre".

### 3. KYC y dos compradores a la vez
1. `comprador-2` (sin KYC) abre la transferencia y toca **Comprar** → sale la hoja de verificar identidad; no se reserva (estado sigue `AVAILABLE`).
2. Darle KYC a `comprador-2` en la base.
3. `comprador-1` y `comprador-2`, cada uno en su teléfono, tocan **Comprar** al mismo tiempo → uno ve el contador de 5 min; el otro "La reservó otra persona". En la base hay una sola reserva.

### 4. Pago aprobado: la plata va al vendedor
1. Quien reservó toca **Pagar con Mercado Pago**, paga con tarjeta a nombre de `APRO`.
2. Vuelve a root: "Confirmando el pago…" y en segundos "Pagaste" con el plazo de entrega.
3. Cuenta de prueba de `vendedor-1`: entró el **total menos el cargo y la comisión de MP**.
4. Cuenta de prueba de `root`: entró **solo el cargo de servicio**. **El precio de la entrada no tiene que aparecer acá.**
5. `transfers.status = 'PAID'`, una fila en `payments` con `status = approved`.

### 5. Tarjeta rechazada
Otra transferencia publicada. Reservar y pagar con titular `OTHE` → MP rechaza; se puede reintentar mientras dure la reserva. Al vencer (≤ 5 min + 1 min del trabajo) → `AVAILABLE`.

### 6. Efectivo que vence
Con `TRANSFERS_ALLOW_CASH=true`: reservar y elegir Abitab o RedPagos en el checkout → "pendiente" (`PAYMENT_PENDING`, la web dice "Te avisamos cuando se acredite"). No pagar. En sandbox el cupón no vence solo rápido: cancelarlo desde la cuenta de prueba del comprador (o esperar el vencimiento). Llega el webhook → `AVAILABLE`.

### 7. Reserva vencida y pago tarde
1. Reservar y **no** pagar → a los 5 min (+1) `AVAILABLE` y otro puede reservarla.
2. Pago tarde: reservar, abrir el checkout y dejarlo abierto. En la base: `UPDATE transfers SET reserved_until = now() - interval '1 minute' WHERE id = '<id>';`, esperar el trabajo (o reiniciar) → `AVAILABLE`. Recién ahí pagar con `APRO` en el checkout que quedó abierto → el backend reembolsa solo: fila en `refunds` con motivo `late_payment`, la plata vuelve al comprador y la transferencia no cambia de dueño.

### 8. Webhooks repetidos y firma mala
1. En el panel de la aplicación, Webhooks → **Simular** (o reenviar) la notificación del pago de la prueba 4 tres veces → tres filas en `payment_webhook_events`, pero la transferencia sigue `PAID` y hay un solo `payments`.
2. Firma mala:
   ```bash
   curl -i -X POST "https://<api de prueba>/v1/webhooks/mercadopago?type=payment&data.id=123456" \
     -H "x-signature: ts=1700000000,v1=deadbeef" -H "x-request-id: prueba-firma"
   ```
   → **401** "firma inválida", sin fila nueva.

### 9. Vendedor que no entrega a tiempo
Una transferencia en `PAID`. Adelantar el plazo: `UPDATE transfers SET delivery_due_at = now() - interval '1 minute' WHERE id = '<id>';`. En ≤ 5 min (o reiniciando) → `REFUNDED`, fila en `refunds` con motivo de entrega vencida. En MP: la plata **sale de la cuenta del vendedor** y vuelve al comprador. Los dos reciben el aviso.

### 10. Confirmar o cerrar solo
1. `vendedor-1` marca **entregada** (con la casilla de que la pasó a su nombre) → `TICKET_SENT`. El comprador ve el plazo para reclamar.
2. Comprador → **Entré bien** → `COMPLETED`.
3. Otra en `TICKET_SENT` sin confirmar: `UPDATE transfers SET auto_complete_at = now() - interval '1 minute' WHERE id = '<id>';` → en ≤ 15 min `COMPLETED` sola.

### 11. Reclamos
1. Dos transferencias en `TICKET_SENT`. En cada una el comprador abre un reclamo con texto y una captura; el vendedor responde una vez.
2. Ajustes → **Reclamos de transferencias** (ADMIN): aparecen las dos en Abiertos, con las evidencias.
3. En una, motivo + **Devolver el pago** → `REFUNDED`, la plata sale del vendedor. En la otra, **Cerrar a favor de quien vendió** → `COMPLETED`. Las dos pasan a Resueltos y las partes ven el motivo en el chat.

### 12. Token del vendedor por vencer
`UPDATE payment_accounts SET expires_at = now() + interval '1 day' WHERE user_id = '<vendedor-1>';` y después:
- Al cobrar: comprar una entrada de `vendedor-1` → el checkout se crea igual y `expires_at` pasa a la fecha nueva que da Mercado Pago (se renovó al cobrar).
- Sin cobro: repetir el `UPDATE` y reiniciar el backend → `renew payment tokens: 1`.

### 13. Checkout desde los tres lados
Repetir la prueba 4 (puede ser con montos de prueba chicos) desde:
- **iPhone:** "Pagar" abre el navegador de adentro; al pagar vuelve, el navegador se cierra solo y el detalle muestra "Pagaste".
- **Android:** abre Chrome Custom Tabs; al pagar sale "Volver a root" (Android no deja cerrarlo solo) y el botón lleva al detalle.
- **Web:** checkout en la misma pestaña y vuelta al detalle.
También: conectar Mercado Pago (prueba 1) desde iPhone y Android.

### 14. Conciliación
Después de todo lo anterior, reiniciar el backend (o esperar la hora) y buscar en el log `reconcile`. **No tiene que haber líneas `⚠️ transfers: reconcile: payment … is … at Mercado Pago and … here`.** Si hay, anotar cuál y qué prueba la dejó así.

## 2. Al terminar

- Sacar `TRANSFERS_ALLOW_CASH` y volver `TRANSFERS_RESERVATION_MINUTES` a 15.
- Borrar la rama de Neon de prueba (pedirlo explícitamente).
- Anotar en el PR de lanzamiento qué pasó en cada prueba. Con las 14 bien, sigue el paso 1 de §5 del plan: ADMIN en producción con montos chicos.
