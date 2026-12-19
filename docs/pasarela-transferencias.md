# Transferencias de entradas con una pasarela de pagos real

> Investigación y diseño, 18/12/2026. Sin código de la feature, sin altas ni contratos. No es asesoría legal ni contable: lo marcado como "consultar" hay que validarlo con un abogado o un contador.
>
> Convenciones: **[C]** confirmado en la fuente oficial · **[F]** fragmento oficial visto en el buscador (la página bloqueó la lectura) · **[I]** inferencia nuestra · **[NP]** no es público.

## Resumen

1. **El problema más grande no es la pasarela, es la ley.** En Uruguay, el Código Penal (art. 360 nº 3, Ley 19.120) castiga vender entradas *sin autorización del organizador y con intención de obtener un provecho*. Montevideo, además, prohíbe la reventa de entradas a cualquier espectáculo público (Digesto, art. D.2798). En CABA es contravención revender con fines de lucro. Antes de cobrar un peso: **cesión al precio original o menos** (que ya es la promesa de la pantalla), idealmente **con autorización de las productoras**, y consulta con un abogado.
2. **Root no tiene que tocar la plata.** Si root cobra al comprador en su cuenta y después le paga al vendedor (lo que hace el código hoy), presta un "servicio de pago y cobranza". En Uruguay eso lleva al registro del BCU y a obligaciones antilavado. En Argentina lleva al registro de PSP del BCRA y a la UIF. Lo que conviene: que la pasarela cobre a nombre del vendedor y root se lleve solo su comisión (*split*).
3. **Para empezar: Mercado Pago, Split de pagos 1:1 (marketplace), solo en Uruguay.** Es la única pasarela con split nativo documentado en UY. El backend ya habla con Mercado Pago (preferencias, webhook firmado), tiene Abitab y RedPagos, y no tiene costo fijo. Contra: cada vendedor necesita cuenta de Mercado Pago verificada, y no hay *escrow* real (se arma con el plazo de liberación, reembolsos y reglas de root).
4. **dLocal: técnicamente sí, para arrancar no.** dLocal Go (pymes) tiene split, pero exige que **cada vendedor abra su cuenta dLocal Go** y le carga a él los contracargos. La otra opción es cobrar todo como root y pagar con *payouts*, que es justo lo que no hay que hacer. dLocal enterprise ("for Platforms", con cuentas de usuario y KYC hecho por dLocal) es el modelo correcto para crecer, pero se contrata por ventas: tarifas y mínimos no son públicos, y los payouts a terceros figuran como "coming soon".
5. **Rentabilidad:** con la pasarela llevándose ~6–7 % (con IVA), **una comisión del 10 % no deja casi nada**. Con un **cargo de servicio del 15 % al comprador**, root se queda con **~USD 2,2 neto por transferencia** (entrada de USD 30–40). Cubre ~USD 150/mes de costos fijos a partir de **~70 transferencias por mes**. Con los 82 usuarios de hoy es una función de producto (confianza, retención), no una fuente de ingresos.
6. **Argentina, después.** Una cuenta uruguaya de Mercado Pago no cobra en pesos argentinos, y el código hoy manda `currency_id: "ARS"`. Hace falta una cuenta o entidad argentina, o un acuerdo con una ticketera que ya tenga reventa oficial (Venti Swap).

---

## 1. Lo que existe hoy

### Qué es una transferencia

Reventa o cesión de **una entrada** de un usuario (vendedor) a otro (comprador), a un precio fijo que pone el vendedor. Root arma un chat entre los dos y cobra con Mercado Pago.

- Backend: `internal/core/domain/transfer.go`, `internal/core/services/transfer_service.go`, `transfer_payments.go`, `internal/adapters/repository/postgres/transfer_repository.go`, `internal/adapters/handlers/transfer_handler.go`, `transfers_flag.go` y `transfer_errors.go`.
- Web: `src/app/transfers/page.tsx` (listado y "Vender"), `src/app/transfers/[id]/page.tsx` (chat y acciones), `src/services/transfers.ts`, `src/hooks/useTransfers.ts` y `src/components/transfers/TransferSkeletons.tsx`.
- **Apagada** en los dos lados. Backend: `TRANSFERS_ENABLED`, y sin ella los endpoints dan 404. Web: `NEXT_PUBLIC_TRANSFERS_ENABLED` (`src/lib/features.ts`) y `next.config.ts`, que redirige `/transfers` a `/events`. El webhook `/v1/webhooks/mercadopago` queda activo igual.
- En la base (proyecto `root-network-db`, solo lectura) hay **11 transferencias de prueba** de agosto y septiembre de 2026: 8 `COMPLETED` y 3 `NEGOTIATING`.

Tabla `transfers`: `id, event_id, seller_id, buyer_id, chat_id, ticket_file_url, status, price_agreed (numeric), created_at, updated_at`. No hay moneda, ni comisión, ni id de pago, ni datos del cobro.

### Estados y quién los mueve

| Estado | Cómo se llega |
|---|---|
| `AVAILABLE` | El vendedor publica (`POST /v1/transfers`, precio > 0). |
| `NEGOTIATING` | Un comprador toca "iniciar trato" (`start-deal`): se crea el chat de tipo transfer. |
| `PAID` | **Solo el webhook de Mercado Pago**, con un pago `approved`, desde `NEGOTIATING` o `TICKET_SENT`. |
| `TICKET_SENT` | El vendedor, desde `NEGOTIATING` o `PAID`, carga `ticket_file_url` (un link). |
| `COMPLETED` / `DISPUTED` | El comprador, desde `TICKET_SENT` ("Sí, ya ingresé bien" / "Reportar problema"). |
| `CANCELLED` | El vendedor antes de cobrar, o el comprador en `NEGOTIATING`. |

Las transiciones están validadas (`TransferStatusChangeAllowed`). El `UPDATE` es condicional, así que dos pedidos a la vez no se pisan. El link a la entrada solo lo ven las partes, y hay tests.

### Qué hace el pago

- `transfer_payments.go` **no es un mock ni una interfaz para pasarelas**. Solo deja en el log un pago aprobado que no movió la transferencia, para detectar un pago doble.
- El cobro real está en `transfer_service.go`:
  - `CreatePaymentPreference` crea una **preferencia de Checkout Pro** con `MERCADOPAGO_ACCESS_TOKEN`, que es la cuenta de root. Manda `currency_id: "ARS"` fijo, `external_reference = transferID`, las `back_urls` a `/transfers/{id}` y `notification_url`. Devuelve el `init_point`.
  - `HandleMercadoPagoWebhook` vuelve a consultar el pago a Mercado Pago (`GET /v1/payments/{id}`). Si está `approved`, pasa la transferencia a `PAID` y deja un mensaje de sistema en el chat.
- El handler valida `x-signature` (HMAC) **solo si está `MERCADOPAGO_WEBHOOK_SECRET`**. Si no, la acepta igual.

### Qué tan cerca está de andar

El "camino feliz" funciona contra Mercado Pago. Como producto de pagos le falta lo esencial:

| Falta | Por qué importa |
|---|---|
| **No hay pago al vendedor.** La plata cae en la cuenta de root y no hay payout ni split. | Pagarle a mano al vendedor es custodiar fondos de terceros, que es lo regulado (ver §6). |
| **ARS fijo**, con una cuenta que sería uruguaya. | En Uruguay el precio está en UYU o USD; una cuenta de MP Uruguay no cobra ARS (§4). |
| **No hay retención real.** La pantalla dice "root retiene el dinero hasta que confirmes que entraste", pero no hay lógica que libere ni devuelva. | Es una promesa al usuario que hoy no se cumple. |
| **No hay tope de precio.** La pantalla dice "Precio tope: el valor de taquilla original", pero el backend acepta cualquier precio. | Es el principal argumento legal (sin lucro) y no se aplica. |
| Se puede pagar **después** de `TICKET_SENT`. | Invierte el riesgo: el vendedor entrega antes de cobrar. |
| Solo procesa `approved`. No hay reembolsos, contracargos, pagos pendientes (Abitab/RedPagos) ni conciliación. | Un pago devuelto o desconocido no cambia nada en root. |
| `DISPUTED` es un estado final sin proceso detrás ("Soporte contactando"). | No hay quién resuelva ni con qué plata. |
| **No pide KYC.** | Root ya tiene `RequireKyc` (lo usan afters y crews); acá no está. |
| La entrega es un link libre (`ticket_file_url`), sin validar. | Una entrada duplicada (el mismo QR vendido dos veces) no se detecta. |
| Web: queda un **`DEBUG TEMPORAL`** visible en el detalle, hay `any` por todos lados, el pago usa `api.post` directo en la página (contra la regla de services/hooks de `AGENTS.md`) y **`window.location.href = init_point` dentro del WebView**. | Mercado Pago deshabilitó el WebView para Checkout Pro (§2). En la app, `allowNavigation` solo deja dominios propios, así que se abre en el navegador del sistema y la vuelta (`back_urls`) cae en Safari, no en la app. |
| Términos: la sección 5 dice que root "facilita la transferencia técnica de accesos". | Hay que reescribirla con las reglas de precio, comisión, disputas y el rol de la pasarela. |

### KYC

Root ya verifica identidad con documento y selfie (Gemini), y valida que el país del documento coincida con el registrado. Sirve para tres cosas:

- **Exigirlo a vendedor y comprador** (`RequireKyc`). Así una disputa o una estafa tiene a una persona identificada detrás, y se puede bloquear a alguien de verdad.
- **No reemplaza el KYC de la pasarela.** Para cobrar, el vendedor igual tiene que verificarse en Mercado Pago (nivel "KYC 6") o en dLocal. Root no le pasa sus datos a la pasarela.
- Más adelante, comparar el nombre del KYC de root con el titular de la entrada nominativa, si la ticketera lo muestra.

---

## 2. Qué tiene que tener la pasarela para este caso

| Necesidad | Por qué | Mínimo aceptable |
|---|---|---|
| Cobro con medios locales | En UY mucha gente paga con débito, Abitab o RedPagos; en AR, con dinero en cuenta de MP y transferencia. | Tarjetas y débito; UY: Abitab/RedPagos; AR: MP y transferencia. |
| **Cobro a nombre del vendedor (split / marketplace)** | Para que root no custodie fondos de terceros (§6). | Split nativo, o cuentas de usuario del lado de la pasarela. |
| Retención hasta confirmar | Proteger al comprador de entradas duplicadas o falsas. | Ideal: escrow con liberación por API. Aceptable: plazo de liberación más reembolso por API. |
| Pago al vendedor | Liquidarle a su banco o billetera. | Lo hace la pasarela desde la cuenta del vendedor, no root. |
| Comisión de root | Ingreso. | `marketplace_fee` o equivalente, facturable. |
| Reembolsos y contracargos | Disputas. | Reembolso total o parcial por API, con contracargos asignados al vendedor (*seller of record*). |
| KYC/AML del vendedor | Exigencia regulatoria de la pasarela. | Lo hace la pasarela. |
| Webhooks firmados, sandbox, idempotencia | Operación confiable. | Los tres. |
| Moneda | UY: UYU y USD; AR: ARS. | Cobrar en la moneda del evento. |
| Checkout dentro de la app | Root es una web en un WebView de Capacitor. | Checkout hosteado que se abra en `SFSafariViewController` / Custom Tabs con vuelta por *universal link*. |

### Apple

La guideline **3.1.3(e)** dice que si la app permite comprar bienes físicos o servicios que se consumen fuera de la app, *debe* usar métodos de compra distintos del In-App Purchase. Una entrada a un evento presencial entra ahí. La 3.1.1 exige IAP solo para contenido o funciones digitales dentro de la app. La 3.1.5 trata de criptomonedas y no aplica, y las guidelines no hablan de reventa ni de pagos P2P. **Conclusión [I, alta confianza]:** se puede (y se debe) cobrar con Mercado Pago o dLocal, sin IAP. La legalidad de la reventa en cada país queda a cargo de root.

Fuente: [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (consultada 18/12/2026; la última revisión encontrada es del [16/10/2026](https://developer.apple.com/news?id=92th7e5i) y en la sección 3 solo tocó la 3.1.1(a)).

### Checkout en la app

Mercado Pago dice que el modelo WebView "se encuentra deshabilitado para todas las integraciones", y para iOS documenta `SFSafariViewController` con vuelta por deep link ([MP, integración móvil](https://www.mercadopago.com.uy/developers/es/docs/checkout-pro/mobile-integration) [C]). En root: abrir el `init_point` con `@capacitor/browser` (SFSafariViewController / Custom Tabs). Las `back_urls` apuntan a `https://www.estoesroot.com/transfers/{id}?status=…`, que la app ya abre como dominio propio. Al volver, la página consulta el estado al backend y **nunca confía en el `status` de la URL**.

---

## 3. dLocal

### Productos

| Producto | Para quién | Qué sirve para root |
|---|---|---|
| **dLocal Payins / Payouts (enterprise)** | Comercios grandes, sobre todo internacionales. Se entra por "Contact sales"; mínimos y tarifas **[NP]**. | Cobro con medios locales y payouts B2C. |
| **dLocal for Platforms** | Marketplaces. Hay una cuenta Platform y "User accounts" de vendedores; dLocal puede hacer el KYC de personas físicas y se elige quién responde por reembolsos y contracargos ([overview, 03/03/2026](https://docs.dlocal.com/docs/platforms-overview), [KYC, 14/05/2026](https://docs.dlocal.com/docs/kyc-requirement-platforms)) [C]. | **Es el modelo correcto** (cuentas de usuario de la pasarela, root solo cobra comisión), pero comercial y sin precios públicos. |
| **dLocal Go** | Pymes y personas, empresas registradas en 17 países incluidos UY y AR ([ayuda, 29/07/2026](https://helpcenter.dlocalgo.com/en/articles/7240022-where-does-my-company-have-to-be-registered-if-i-want-to-open-a-dlocal-go-account)). "Entertainment and Recreation" figura entre los rubros admitidos ([FAQ](https://helpcenter.dlocalgo.com/en/articles/6960212-faq-account-setting)) [C]. | Cobrar lo propio de root, sí. Para P2P tiene las trabas de abajo. |

### Detalle

- **Medios de cobro [C]:**
  - UY: Visa, Master, Diners, OCA, Lider, **Abitab, RedPagos** y transferencia online ([docs UY, 06/08/2026](https://docs.dlocal.com/docs/uruguay)).
  - AR: tarjetas, transferencia, Rapipago, Pago Fácil, QR interoperable y MODO; **Mercado Pago no figura** ([docs AR, 06/11/2026](https://docs.dlocal.com/docs/argentina)).
- **Split en dLocal Go [C]:** funciona entre **dos cuentas dLocal Go**, con un porcentaje fijo. **El seller asume reembolsos y contracargos.** No sirve para pagos solo autorizados ([docs split](https://docs.dlocalgo.com/integration-api/accept-payments/split-payments.md), [ayuda, 16/09/2025](https://helpcenter.dlocalgo.com/en/articles/12059682-split-payments)). Para root, eso significa que cada vendedor ocasional tendría que abrir una cuenta dLocal Go. Es una fricción enorme por una entrada.
- **Payouts en dLocal Go [C]:** salen del saldo a la cuenta bancaria de un tercero, B2B o B2C, en UY y AR. La v2 verifica beneficiarios con "Proof of Life" ([docs](https://docs.dlocalgo.com/integration-api/send-money-and-manage-funds.md)). Comisiones y requisitos para habilitarlo **[NP]**. Cobrar como root y pagar con payout es **custodia de fondos** (§6).
- **Retención:** autorización y captura **solo con tarjeta de crédito**, sin plazo máximo publicado ([docs](https://docs.dlocalgo.com/integration-api/accept-payments/authorization-and-capture.md)). En for Platforms, el split se hace al capturar, pero los fondos quedan "in transit" sin escrow condicionado ([split, 27/07/2026](https://docs.dlocal.com/docs/split-payments-platforms)). Los payouts de Platforms a cuentas de terceros figuran **"Coming soon"** (solo a cuentas propias del usuario) ([03/03/2026](https://docs.dlocal.com/docs/payouts-platforms)).
- **Tarifas de dLocal Go:** sin alta ni mensualidad ([coverage](https://dlocalgo.com/en/coverage)). Para UY, un resultado de búsqueda atribuye a esa página **tarjetas 4,99 %** y **efectivo USD 0,40 + 0,99 %**, más IVA. **No lo pudimos ver en la página (carga dinámica): confirmarlo.** AR **[NP]**.
- **Liquidación:** tarjetas a 7 días; transferencia y efectivo a 3; después ~48 h hábiles al banco ([coverage](https://dlocalgo.com/en/coverage)).
- **Payouts por país (enterprise) [C]:** UY a banco con CI, en UYU o USD ([08/09/2026](https://docs.dlocal.com/docs/uruguay-payouts-v3)); AR a CBU/CVU/alias con CUIT/CUIL, en ARS ([03/03/2026](https://docs.dlocal.com/docs/argentina-payouts-v3)).
- **Rubros prohibidos:** no encontramos una lista pública ni para dLocal ni para dLocal Go. Los [T&C](https://www.dlocal.com/legal/terms-and-conditions/) solo hablan del sitio. **Hay que preguntar por escrito si aceptan reventa P2P de entradas.**
- **Integración:** sandbox, webhooks y checkout hosteado o redirect en los dos productos [C].

### ¿Sirve? ¿Es rentable?

- **Sirve para cobrar lo propio**, por ejemplo si root algún día vende entradas como agente de una productora o cobra suscripciones. Con ~6,1 % con IVA (si se confirma 4,99 %), cuesta lo mismo que Mercado Pago a 21 días.
- **Para P2P, hoy no conviene.** El split de Go le exige al vendedor una cuenta dLocal Go. El payout B2C convierte a root en custodio. Y for Platforms, que es lo correcto, es enterprise: sin precios ni mínimos públicos, y con un proceso comercial pensado para volúmenes muy superiores a los de root hoy [I].
- **Para crecer:** si root llega a cientos de transferencias por mes o firma convenios con productoras, vale la pena pedir una propuesta a **dLocal for Platforms** (cuentas de usuario con KYC de dLocal) y compararla con Mercado Pago.

---

## 4. Alternativas

### Mercado Pago

- **Checkout Pro:**
  - Tarifas UY [F]: en el momento **5,99 %**, a 21 días **4,99 %**, más IVA ([MP UY](https://www.mercadopago.com.uy/herramientas-para-vender/check-out)).
  - Tarifas AR [F]: al instante 6,29 %, 10 días 4,39 %, 18 días 3,39 %, 35 días 1,49 %, más IVA ([MP AR](https://www.mercadopago.com.ar/herramientas-para-vender/check-out), [ayuda 26748](https://www.mercadopago.com.ar/ayuda/26748)).
  - Ninguna página muestra fecha de vigencia; la tarifa real de cada cuenta está en su panel. La de Abitab/RedPagos **[NP]**.
- **Split de pagos 1:1 [C]:**
  - Disponible en AR, BR, CL, CO, MX, PE y **UY** ([landing](https://www.mercadopago.com.uy/developers/es/docs/split-payments/landing)).
  - El vendedor necesita **cuenta propia de MP verificada (nivel "KYC 6")**, la app de MP, y autorizar a root por OAuth ([requisitos](https://www.mercadopago.com.uy/developers/es/docs/split-payments/prerequisites)).
  - El pago se crea con el token del vendedor y la comisión de root va en `marketplace_fee`. MP descuenta primero su comisión y después la de root ([integración](https://www.mercadopago.com.uy/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace)).
  - Los reembolsos se descuentan proporcionalmente del vendedor y de root, y necesitan saldo.
  - El split no admite "transferencias de instituciones financieras externas".
- **Retención:** `capture=false` (reserva de valor) existe **solo en Checkout API**, con tarjeta; dura **7 días en AR**, y el plazo en UY **[NP]** ([reserva](https://www.mercadopago.com.ar/developers/es/docs/checkout-api/payment-management/make-value-reserve)) [C].
- **Reembolsos:** totales o parciales, **hasta 180 días** ([docs](https://www.mercadopago.com.uy/developers/es/docs/checkout-pro/payment-management/refunds-cancellations)) [C].
- **Contracargos:** se gestionan por API con la evidencia antes de un plazo; si no hay cobertura, se le descuentan al vendedor ([docs](https://www.mercadopago.com.uy/developers/es/docs/checkout-pro-orders/chargebacks/manage)) [C].
- **Payouts por API:** documentados en AR, BR, MX y CL; **la página de UY da 404** ([AR](https://www.mercadopago.com.ar/developers/es/docs/payouts/overview)).
- **Webhooks:** firmados con `x-signature` (HMAC-SHA256); hay que responder en menos de 22 s o reintentan ([docs](https://www.mercadopago.com.uy/developers/es/docs/your-integrations/notifications/webhooks)). Hasta 15 cuentas de prueba [C].
- **Moneda:** una cuenta argentina cobra solo en ARS a clientes del mismo país ([FAQ](https://www.mercadopago.com.ar/developers/en/docs/resources-faqs/payments)). Cross Border está documentado solo para MX y CO [C]. **Una cuenta uruguaya no cobra ARS** [I].
- **Términos:** prohíben pagos cuyo objeto infrinja la ley ([T&C UY](https://www.mercadopago.com.uy/ayuda/terminos-y-condiciones-uy_2834) [F]). La lista de actividades prohibidas dio 403. Si la reventa con ganancia es ilegal en UY, también lo es para MP.

### Stripe

**No opera con empresas de UY ni de AR**; en Latinoamérica solo BR y MX ([stripe.com/global](https://stripe.com/global)). Connect no paga en forma estándar a cuentas de UY/AR ([cross-border payouts](https://docs.stripe.com/connect/cross-border-payouts)); solo stablecoins en beta privada. Atlas (sociedad en Delaware, USD 500 más USD 100/año, [stripe.com/atlas](https://stripe.com/atlas)) no resuelve cobrar en moneda local ni pagar a vendedores locales. **Descartado.**

### PayPal

Multiparty acepta vendedores *business* de UY y AR solo con PayPal Checkout, sin tarjetas ([docs](https://developer.paypal.com/docs/multiparty/seller-onboarding/)), y la plataforma necesita aprobación. Comisión de ~5,4 % más fijo, 3,5 % de conversión, en USD [F]. Casi nadie paga entradas así. **Descartado.**

### Pasarelas uruguayas

- **Handy** (grupo Itaú):
  - Pasarela, links y POS. Cobra tarjetas, bancos online y RedPagos, pero no se ve Abitab.
  - Tarifas desde el 1/1/2025, más IVA ([tasas](https://handy.uy/planes/tasas/)): débito 2,25 %; crédito 4,85 % a 25 días o 5,99 % en el día; hasta 400 UI por mes.
  - **Sin split ni pagos a terceros [NP].**
- **Plexo** (Red Visual, 100 % Itaú):
  - Es un gateway con PCI. Según la búsqueda está registrado en el BCU como adquirente y PSPC [I].
  - Split y tarifas **[NP]**: hay que preguntar.
- **Bamboo Payment** (Montevideo):
  - Funciona como **Payfac**, sin contratos propios con adquirentes, o como gateway ([docs UY](https://docs.bamboopayment.com/docs/uruguay)).
  - Cobra tarjetas, RedPagos, transferencia y Abitab (según otras páginas).
  - **Payouts masivos a bancos de UY y AR** ([payouts](https://docs.bamboopayment.com/docs/payouts-countries)).
  - Sin split nativo; tarifas **[NP]**. Cobrar y pagar con payouts vuelve a ser custodia de root.
- **Transferencia bancaria directa, sin pasarela:**
  - UY tiene transferencias instantáneas entre bancos ([Presidencia, sep 2024](https://www.gub.uy/presidencia/comunicacion/noticias/banco-central-impulsa-eficiencia-seguridad-accesibilidad-del-sistema-pagos)). AR, Transferencias 3.0 con alias/CVU ([BCRA](https://www.bcra.gob.ar/transferencias-3-0/)).
  - No cuesta nada, pero no hay retención ni reembolso.
  - Si la plata pasa por una cuenta de root, es custodia. Si va directo del comprador al vendedor, root no protege a nadie.

### Comparación

| | Países | Medios locales | Split / escrow | Pago al vendedor | Costo (cobro) | Liquidación | Integración | Requisitos |
|---|---|---|---|---|---|---|---|---|
| **MP Split 1:1** | UY, AR (cuentas separadas) | UY: tarjetas, débito, Abitab, RedPagos, saldo MP. AR: saldo MP, tarjetas, efectivo | **Split nativo**; sin escrow (plazo de liberación más reembolso; `capture=false` solo API y tarjeta) | Lo cobra directo el vendedor en su cuenta MP | UY 5,99 % / 4,99 % (21 d) + IVA; AR 1,49–6,29 % + IVA [F] | Según el plazo elegido | **Fácil**: el código ya usa MP; suma OAuth | Cuenta empresa de root; vendedor con cuenta MP KYC 6 |
| **dLocal Go** | UY, AR y 15 más | Tarjetas, Abitab, RedPagos, transferencia | Split entre cuentas Go (el vendedor necesita una); auth/captura con crédito | Payouts B2C desde el saldo de root (custodia) | UY 4,99 % tarjeta, USD 0,40 + 0,99 % efectivo, + IVA (sin confirmar); AR [NP] | Tarjetas 7 d, efectivo 3 d, más 48 h | Media | Empresa o persona; sin mínimo publicado |
| **dLocal for Platforms** | LatAm | Los mismos | Cuentas de usuario y split al capturar; sin escrow condicionado | A cuenta propia del usuario (a terceros "coming soon") | [NP] | [NP] | Media-alta | Contrato comercial |
| **Bamboo** | UY, AR y más | Tarjetas, RedPagos, transferencia, Abitab | No | Payouts (custodia de root) | [NP] | Payouts en el día o 1–2 días | Media | Contrato |
| **Handy** | UY | Tarjetas, bancos, RedPagos | No | No | 2,25–5,99 % + IVA + hasta 400 UI/mes | 1–25 d | Media | Afiliación |
| **Plexo** | UY | Tarjetas, Abitab, RedPagos | [NP] | [NP] | [NP] | [NP] | Media | Contrato; quizá adquirentes |
| **Stripe** | No opera en UY/AR | | | | | | | Descartado |
| **PayPal** | UY/AR solo PayPal | Ninguno local | Multiparty con aprobación | Sí, en USD | ~5,4 % + fijo + 3,5 % FX [F] | | Media | Descartado |
| **Transferencia directa** | UY, AR | Transferencia | No | Directo | 0 | Instantánea | Trivial | Sin protección |

---

## 5. Rentabilidad

### Supuestos

- **Precio medio de la entrada:** precios de las entradas en la base de root, eventos de los últimos 60 días en adelante, sin cortesías ni canjes:
  - **UY en UYU:** 27 eventos, mediana de todas las tandas **UYU 1.250**, la entrada más barata por evento en mediana UYU 575.
  - **UY en USD:** 14 eventos, mediana **USD 65**.
  - **AR en ARS:** 51 eventos, mediana **ARS 40.000**.
  - Se revenden más las fechas grandes, así que suponemos **USD 40 en UY y USD 30 en AR**. Los tipos de cambio no están verificados; los cálculos van en USD.
- **Comisión de root:** cargo de servicio al comprador sobre el precio original. Con el split, MP cobra su comisión sobre el total. Root ajusta `marketplace_fee` para que el **vendedor reciba exactamente el precio original** y absorbe el costo de la pasarela.
- **Pasarela:** MP UY a 21 días: 4,99 % + 22 % IVA = **6,09 %**. En el momento: 7,31 %. MP AR a 18 días: 3,39 % + 21 % = **4,10 %**.
- **IVA sobre la comisión de root:** 22 % en UY. En AR, 21 % (servicio digital del exterior, a confirmar).
- **Fraude, contracargos y devoluciones que root absorbe:** **1 % del monto de las entradas**. Es un supuesto conservador para un piloto con KYC obligatorio.
- **Costos fijos atribuibles:** ~**USD 150/mes** (estimado): facturación electrónica de la comisión, tiempo de soporte y disputas, monitoreo. El desarrollo no entra. **Una vez:** consulta legal y contable, ~USD 1.000–3.000 (estimado, pedir presupuesto).

### Por transferencia

| Caso | Cargo 10 % → neto root | Cargo 15 % → neto root |
|---|---|---|
| UY, MP en el momento (7,31 %) | USD 0,24 | USD 1,76 |
| UY, MP a 21 días (6,09 %) | USD 0,68 | **USD 2,22** |
| UY, dLocal Go 4,99 % + IVA (sin confirmar; sin costo de payout) | USD 0,68 | USD 2,22 |
| AR, MP a 18 días (4,10 %) | USD 1,06 | **USD 2,25** |
| AR, MP al instante (7,61 %) | USD 0,10 | USD 1,25 |

Ejemplo UY con 15 %: el comprador paga USD 46. MP se queda con USD 2,80 y el vendedor recibe USD 40. `marketplace_fee` es USD 3,20, que menos IVA son USD 2,62, y menos el 1 % de fraude (USD 0,40) quedan **USD 2,22**.

**Lecturas:**
- Con un 10 % la pasarela se come casi todo. Hace falta **≥ 15 % al comprador**, o 10 % al comprador más 5 % al vendedor. Como referencia, Venti Swap cobra un cargo al comprador y le paga al vendedor 48–72 h hábiles después del evento ([Venti](https://intercom.help/venti-latam/es/articles/9693230-que-es-venti-swap)).
- **El plazo de liberación largo es a la vez más barato y la retención que se necesita.** Un vendedor que cobra a los 21 días ya cubre el día del evento y la ventana de disputa.

### Escenarios mensuales

Mezcla de 60 % UY y 40 % AR, 15 % de cargo, ~USD 2,23 neto por transferencia:

| Escenario | Transferencias/mes | Monto de entradas | Neto root | Después de USD 150 fijos |
|---|---|---|---|---|
| Bajo (piloto, ~80–300 usuarios) | 20 | USD 720 | USD 45 | **−USD 105** |
| Medio | 150 | USD 5.400 | USD 335 | USD 185 |
| Alto | 600 | USD 21.600 | USD 1.340 | USD 1.190 |

**Punto de equilibrio: ~70 transferencias por mes** para los costos fijos. La consulta legal se recupera en 1–2 años en el escenario medio. Con el tamaño de hoy, **la transferencia segura es una función de confianza y retención** (y un argumento para negociar con productoras), no un negocio por sí misma. Sin pasarela no hay ingreso ni costo, pero tampoco protección.

---

## 6. Legal y riesgos (alto nivel, consultar)

### Root tocando la plata

- **Uruguay:**
  - Las personas jurídicas que prestan "en forma habitual y profesional" servicios de pago y/o cobranza deben inscribirse en el **registro de PSPC del BCU**. Hay que presentar manual de operaciones, controles internos y mecanismos antilavado ([trámite, act. 28/09/2026](https://www.gub.uy/tramites/solicitud-inscripcion-registro-entidades-prestan-servicios-pago-cobranza)) [C].
  - Quienes prestan servicios de pago y cobranza son sujetos obligados de la **Ley 19.574** (antilavado) ([IMPO](https://www.impo.com.uy/bases/leyes/19574-2017-2)) [C].
  - Cobrar al comprador en la cuenta de root y pagarle después al vendedor encaja ahí con mucha probabilidad [I].
- **Argentina:** la Com. A 7907 del BCRA (01/12/2023) obliga a registrarse a quien agrega o subadquiere y "actúa como cliente receptor de los fondos" ([A7907](https://www.bcra.gob.ar/Pdfs/comytexord/A7907.pdf)) [C]. Para inscribirse hace falta una sociedad local. La Ley 27.739 hizo a esos proveedores sujetos obligados ante la UIF ([UIF](https://www.argentina.gob.ar/uif/sujetos-obligados)) [C].
- **Mitigación:** con el split, el pago se acredita en la cuenta del vendedor, la pasarela regulada hace el KYC y la liquidación, y root solo cobra `marketplace_fee`. No hay norma del BCU que lo diga expresamente: **es la primera pregunta para el abogado.** El código actual (todo a la cuenta de root) **no debe salir así.**

### Reventa de entradas

- **Uruguay:**
  - El Código Penal, art. 360 nº 3 (Ley 19.120, 2013), castiga a quien venda o comercialice entradas sin autorización fehaciente del organizador y con intención de obtener un provecho. Pena: 7 a 30 días de trabajo comunitario y decomiso ([IMPO](https://impo.com.uy/bases/leyes-originales/19120-2013/1)) [C].
  - Montevideo, art. D.2798 (1979): "Queda prohibida la reventa de entradas a cualquier espectáculo público" ([Digesto](https://normativa.montevideo.gub.uy/articulo/48466)) [C].
- **Argentina:** el Código Contravencional de CABA (art. 91, hoy 93 según el Digesto) castiga revender con fines de lucro entradas a espectáculos masivos ([Boletín Oficial CABA](https://boletinoficial.buenosaires.gob.ar/normativaba/norma/268987)) [C]. El proyecto 0932-D-2025, que liberaba la reventa, no avanzó.
- **Mitigación [I]:**
  - **Precio tope = precio original**, validado contra las tandas del evento en `ticket_tiers` y con comprobante de compra.
  - La comisión de root es un **servicio de la plataforma, no ganancia del vendedor**.
  - Llamarlo **"cesión"** o "transferencia".
  - Mejor todavía, **acuerdos con productoras** que autoricen la cesión en root. La red de RRPP de root es la vía.
  - Igual consultar si la ordenanza de Montevideo alcanza a la cesión sin lucro.

### Ticketeras y fraude

- **Venti** tiene reventa oficial (Venti Swap): el QR se libera horas antes del evento ([Venti QR](https://intercom.help/venti-latam/es/articles/7987938-como-funcionan-mis-entradas-qr)) [C].
- Términos de organizadores que venden por **Passline** anulan la entrada si se revende ([ejemplo](https://www.edsheeran.com/sites/g/files/g2000021856/files/2026-04/Ed%20Sheeran%20Paraguay%202026%20-%20T%26Cs_IGDQ93mT2fEgTb.pdf)) [C].
- **RedTickets** no dice nada sobre transferencias ([TyC](https://boleteria.redtickets.uy/tyc_compra)); Entraste, MiEntrada, Cobra Ticket y Ticketek **[NP]**.
- Ticketmaster compró RED UTS en Uruguay ([El Observador, 3/8/2026](https://www.elobservador.com.uy/cafe-y-negocios/la-principal-empresa-global-venta-entradas-ticketmaster-desembarca-uruguay-adquirir-la-uruguaya-red-uts-n6052911)).
- **El riesgo principal es la entrada duplicada:** el mismo QR estático, vendido dos veces o usado por el vendedor. Cómo confirmar antes de liberar:
  1. **Transferencia nominal en la ticketera** (cambia el titular o regenera el QR). Es la mejor: el comprador confirma que la ve en su cuenta de la ticketera y el QR viejo deja de valer.
  2. **QR estático (PDF):** solo con la liberación **después del evento**, cuando el comprador confirma que entró, más un cierre automático (por ejemplo, evento + 24 h sin disputa).
  3. Ticketeras cuyas condiciones anulan la entrada revendida: no permitirlas, o avisarlo.
  4. **KYC de las dos partes**, límite de transferencias por persona y evento, y bloqueo a quien pierde una disputa.

### Facturación e impuestos

- **UY:** la intermediación por plataformas está gravada por IVA (Dec. 220/998, art. 26 ter, [IMPO](https://impo.com.uy/bases/decretos/220-1998/26_TER)), así que root factura **su comisión** con CFE al comprador. Si el monto de la entrada no pasa por root (split), no integra sus ingresos. Confirmarlo con el contador, junto con IRAE e IRPF del vendedor ocasional.
- **AR:** la comisión cobrada desde el exterior puede ser servicio digital (IVA 21 %, percepción RG 4240, [ARCA](https://www.arca.gob.ar/iva/servicios-digitales/reg-percepcion-4240.asp)). Consultar.

---

## 7. Recomendación y diseño

### Qué pasarela

- **Para empezar (UY): Mercado Pago, Split 1:1, Checkout Pro.**
  - Es la única con split nativo documentado en Uruguay, así que root no custodia nada.
  - Tiene Abitab y RedPagos, no tiene costo fijo, y el código ya integra MP.
  - El vendedor tiene que conectar su cuenta MP. Es la fricción aceptada: más fácil que abrir una cuenta dLocal Go o un registro en el BCU.
- **Argentina:** no lanzar con la cuenta uruguaya.
  - Opción a: abrir una entidad o cuenta argentina de MP y usar el mismo split con vendedores argentinos. Hay que confirmar con MP si una aplicación de marketplace de MP Uruguay puede conectar vendedores de MP Argentina. Lo más probable es que no.
  - Opción b: aliarse con Venti, que ya tiene Swap, para los eventos de Venti.
- **Para crecer:** pedir propuesta a **dLocal for Platforms** (cuentas de usuario con KYC de dLocal y payouts a la cuenta del propio usuario) y a **Bamboo**. Conviene cuando se pase de ~150 transferencias por mes, cuando la fricción de "tener MP" frene ventas, o si root se registra como PSPC. Sumar dLocal no exige reescribir nada si se arma la interfaz `PaymentProvider` de abajo.

### Flujo

1. **Vendedor (una vez):** KYC de root aprobado → "Conectá Mercado Pago" (OAuth). Root guarda el token cifrado.
2. **Publicar:**
   - El vendedor elige el evento, la tanda (de `ticket_tiers`) y la ticketera.
   - Sube el comprobante de compra (mail o PDF; Gemini puede chequear evento, tanda, precio y nombre).
   - Pone un precio **≤ al de la tanda**.
   - El backend valida el tope y la moneda del evento (UYU o USD).
   - Estado `AVAILABLE`.
3. **Comprar:**
   - El comprador, con KYC, toca "Comprar".
   - Se **reserva** por 15 minutos (`RESERVED`) y nadie más puede comprarla.
   - Se crea la preferencia **con el token del vendedor**: `items` con el precio, `marketplace_fee` (el cargo de root menos la comisión estimada de MP), `currency_id` del evento, `external_reference`, `notification_url` y un header de idempotencia.
   - La app abre el checkout en SFSafariViewController / Custom Tabs.
4. **Pago:**
   - El webhook confirma el pago (consultando a MP con el token del vendedor) → `PAID`. Con Abitab o RedPagos, `PAYMENT_PENDING` hasta `approved`; si vence, vuelve a `AVAILABLE`.
   - Root factura el cargo de servicio (CFE).
   - Recién ahí se abre el chat y se le pide la entrega al vendedor.
5. **Entrega (vendedor):**
   - **Nominal:** transfiere en la ticketera al mail del comprador → `TICKET_SENT`.
   - **QR estático:** sube el archivo (con la URL firmada en S3, no un link libre) → `TICKET_SENT`.
   - Plazo para entregar: 24 h o hasta 6 h antes del evento. Si no entrega, **reembolso total automático** → `REFUNDED`.
6. **Confirmar:**
   - **Nominal:** el comprador confirma que la ve en su cuenta de la ticketera.
   - **QR estático:** el comprador confirma después de entrar.
   - Si no confirma ni disputa hasta **evento + 24 h**, se completa solo → `COMPLETED`.
7. **Liberar:** con el split no hay un paso de liberación de root. La plata ya está en la cuenta MP del vendedor, **disponible según su plazo de liberación** (recomendado: 21 días en UY, que además es lo más barato). Lo que root controla es **no completar** mientras haya disputa y poder reembolsar.
8. **Disputa:**
   - El comprador abre la disputa antes de evento + 24 h, con su motivo y evidencia → `DISPUTED`. Se le pide evidencia al vendedor (48 h).
   - Root decide → `RESOLVED_REFUND` (reembolso por API: sale proporcional del vendedor y de root) o `RESOLVED_RELEASE`.
   - Si el vendedor no tiene saldo (ya retiró), root reembolsa su parte y el resto queda como deuda: se bloquea al vendedor y se gestiona con su KYC. Ese es el "1 % de fraude" del modelo.
9. **Contracargo:** llega por webhook (`chargebacks`) → `CHARGEBACK`. Root sube la evidencia (chat, confirmaciones, comprobantes) antes del plazo; el costo lo absorbe el vendedor, que es el *seller of record*.
10. **Cancelación:** el vendedor cancela antes del pago (después del pago es reembolso, con penalización a su reputación). Si el evento se cancela, se devuelve todo.

### Cambios en el backend (Go)

- **Puerto `PaymentProvider`** (`CreateCheckout`, `GetPayment`, `Refund`, `GetChargeback`, `ConnectSeller`/`RefreshToken`). Adaptador `mercadopago` en `internal/adapters/payments/`, que saca el HTTP de `transfer_service.go`. Más adelante, `dlocal`.
- **Tablas nuevas:**
  - `payment_accounts`: `user_id`, `provider`, `provider_user_id`, `country`, tokens **cifrados** (KMS o clave fuera de la base), `expires_at`, `status`.
  - `payments`: `transfer_id`, `provider`, `provider_payment_id` UNIQUE, `status`, `amount`, `currency`, `provider_fee`, `marketplace_fee`, `raw` JSONB, fechas.
  - `refunds`.
  - `payment_webhook_events`: `provider`, `event_id`/`(topic,id)` UNIQUE, `received_at`, `processed_at`, `error`.
  - `transfer_disputes`: motivo, evidencia, plazos, resolución, quién resolvió.
- **`transfers` suma:** `currency`, `face_value`, `ticket_tier`, `ticketera`, `delivery_method` (nominal | file), `service_fee`, `seller_payout`, `reserved_until`, `delivery_due_at`, `auto_complete_at`, `proof_file_key`. Las migraciones van con `ALTER … ADD COLUMN IF NOT EXISTS`, como el resto.
- **Estados:** `AVAILABLE → RESERVED → PAYMENT_PENDING → PAID → TICKET_SENT → COMPLETED`, con `DISPUTED → RESOLVED_REFUND | RESOLVED_RELEASE`, más `REFUNDED`, `CHARGEBACK` y `CANCELLED`. **Se saca "pagar después de `TICKET_SENT`".** Todo con el `UPDATE` condicional que ya existe y tests de la tabla de transiciones.
- **Webhook:**
  - `MERCADOPAGO_WEBHOOK_SECRET` **obligatorio en producción**: no arrancar sin él, como con `JWT_SECRET`.
  - Guardar el evento primero (deduplicado) y responder 200 rápido (< 22 s); procesar aparte.
  - Manejar `approved`, `pending`, `rejected`, `refunded`, `charged_back` y la desconexión de OAuth.
- **Idempotencia:** header `X-Idempotency-Key` en la creación de pagos y en los reembolsos (clave = `transfer_id` + intento); `provider_payment_id` único.
- **Trabajos programados:**
  - Liberar reservas vencidas.
  - Reembolsar si el vendedor no entregó a tiempo.
  - Completar solo a evento + 24 h.
  - **Conciliación diaria:** buscar en MP los pagos por `external_reference` y comparar con `payments`. Alertar las diferencias.
  - Refrescar tokens OAuth.
- **Rutas:** `RequireKyc` en publicar, comprar y conectar MP. Tope de precio y moneda validados en el servidor. Límite de publicaciones por evento y persona.
- **Panel de admin** mínimo para disputas: ver chat, evidencia y resolver.

### Cambios en la web (Next.js)

- `src/services/transfers.ts`: tipos (`Transfer`, `TransferStatus`, `PaymentBreakdown`) en lugar de `any`. Suma `payTransfer`, `connectMercadoPago`, `openDispute` y `confirmReceived`. El pago pasa a `useTransfers`/`useMutation`, nada de `api.post` en la página.
- **Sacar el `DEBUG TEMPORAL`** de `/transfers/[id]`.
- Checkout con `@capacitor/browser` en la app nativa (y en una pestaña nueva en la web). La vuelta va a `/transfers/{id}`, que muestra "Confirmando pago…" y consulta el estado al backend, sin confiar en `?status=`.
- **"Vender":** paso de KYC, "Conectá Mercado Pago", evento → tanda (precio tope mostrado) → ticketera y tipo de entrega → comprobante.
- **"Comprar":** desglose (precio de la entrada + cargo de servicio = total), aviso de la regla de la ticketera y del plazo de disputa.
- Por estado: contador de reserva, instrucciones de entrega por ticketera, "La recibí / Entré bien", disputa con evidencia y estado de reembolso.
- Términos (§5) y una pantalla de ayuda con las reglas. Avisos `transfer.*` con textos reales (hoy dice "cambió a PAID").
- Analítica: eventos `transfer_*` del Tracking Plan.
- Prender `NEXT_PUBLIC_TRANSFERS_ENABLED` y `TRANSFERS_ENABLED` juntas, primero para testers (como los eventos de prueba).

### Plan por etapas

| Etapa | Qué hace el usuario (negocio) | Qué hace el código |
|---|---|---|
| **0. Validar (2–4 semanas)** | Consulta con el abogado: art. 360 nº 3, D.2798 de Montevideo, si el split evita el registro PSPC, términos. Consulta con el contador: IVA/IRAE de la comisión, CFE. Hablar con 2–3 productoras por la autorización de cesión. Preguntar a MP por escrito: split en UY (plazo de liberación del vendedor, reembolso con saldo no liberado, Abitab/RedPagos en split, reventa en sus políticas, conexión de vendedores de MP AR). Pedir cotización y lista de rubros prohibidos a dLocal Go / for Platforms y a Bamboo. | Nada de la feature. Como mucho, sacar el `DEBUG TEMPORAL` y dejar el webhook con firma obligatoria. |
| **1. Piloto UY con MP Split** | Cuenta empresa de MP Uruguay (RUT, representante legal), aplicación de marketplace en MP Developers, 15 cuentas de prueba. Términos nuevos publicados. 1–2 productoras aliadas. | Puerto `PaymentProvider` + adaptador MP con OAuth, tablas nuevas, estados, webhook robusto, idempotencia, trabajos programados, tope de precio, KYC obligatorio, UI de vender/comprar/disputar, checkout fuera del WebView. Sandbox completo. Prendido solo para testers y después para los eventos de las productoras aliadas. |
| **2. Operación** | Proceso de soporte y disputas (quién decide, en cuánto tiempo). Revisar métricas: conversión, disputas, contracargos. | Conciliación y alertas, panel de disputas, analítica, chequeo del comprobante con Gemini, cierre automático. |
| **3. Argentina** | Decidir entre entidad o cuenta argentina con MP AR, o alianza con Venti. Contador argentino (IVA servicios digitales, percepciones). | Segundo adaptador o configuración por país (`country` del evento → cuenta MP de ese país, ARS). |
| **4. Crecer** | Si pasa de ~150 transferencias por mes o MP frena ventas: negociar con dLocal for Platforms o Bamboo; evaluar el registro PSPC si root quiere custodiar (escrow real). | Adaptador `dlocal` sobre el mismo puerto. |

### Preguntas abiertas que bloquean la etapa 1

1. ¿La cesión al precio original con un cargo de servicio de root evita el art. 360 nº 3 y el D.2798? ¿Hace falta autorización de la productora?
2. ¿Con split de MP, root queda fuera del registro PSPC del BCU?
3. En MP Split Uruguay: ¿el plazo de liberación lo elige el vendedor? ¿Se puede reembolsar con el dinero no liberado aunque el vendedor no tenga saldo disponible? ¿Abitab y RedPagos funcionan con split?
4. ¿MP, dLocal y Bamboo aceptan reventa o cesión de entradas en sus políticas?
