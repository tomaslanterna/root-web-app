import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const rootLayout = fs.readFileSync(new URL("../../layout.tsx", import.meta.url), "utf8");
const flyer = fs.readFileSync(new URL("../../../components/events/EventFlyer.tsx", import.meta.url), "utf8");

// Si los estilos del detalle llegan recién al tocar un evento, React espera a que carguen y mientras muestra
// loading.tsx (el esqueleto gris) en vez del afiche: en WebKit pasaba en 2 de cada 3 aperturas (23/12).
test("los estilos del detalle del evento se cargan con la app, no al abrir el evento", () => {
  assert.match(rootLayout, /^import "@\/components\/events\/detail\/event-detail\.css";$/m);
});

test("el flyer que ya cargó la tarjeta se dibuja en el primer cuadro del detalle", () => {
  const quick = flyer.slice(flyer.indexOf("function FlyerQuickImage"), flyer.indexOf("/** El afiche ampliado"));
  assert.match(quick, /unoptimized/);
  assert.match(quick, /loading="eager"/);
  assert.match(quick, /decoding="sync"/);
});
