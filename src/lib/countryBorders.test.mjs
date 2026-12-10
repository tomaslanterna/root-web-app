import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(new URL("./countryBorders.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText,
  { exports: exported },
);
const { countryAt } = exported;

const CASES = {
  UY: {
    Montevideo: [-34.906, -56.186], "Punta del Este": [-34.963, -54.949], "La Barra": [-34.918, -54.858],
    "José Ignacio": [-34.846, -54.636], Maldonado: [-34.9, -54.95], Colonia: [-34.471, -57.844], Carmelo: [-34.0, -58.287],
    "Nueva Palmira": [-33.873, -58.417], Dolores: [-33.53, -58.217], Mercedes: [-33.252, -58.03],
    "Fray Bentos": [-33.133, -58.3], "Las Cañas": [-33.17, -58.36], "Nuevo Berlín": [-32.98, -58.06],
    "San Javier": [-32.665, -58.133], Paysandú: [-32.321, -58.076], Salto: [-31.389, -57.961], "Costanera de Salto": [-31.387, -57.974],
    "Termas del Daymán": [-31.457, -57.907], "Termas del Arapey": [-30.95, -57.52], Belén: [-30.787, -57.777],
    "Bella Unión": [-30.259, -57.599], Artigas: [-30.41, -56.47], Rivera: [-30.91, -55.55], Tacuarembó: [-31.72, -55.98],
    Melo: [-32.37, -54.17], "Río Branco": [-32.6, -53.39], "Treinta y Tres": [-33.23, -54.38], Chuy: [-33.697, -53.457],
    "Cabo Polonio": [-34.4, -53.78], "Punta del Diablo": [-34.04, -53.54], Rocha: [-34.48, -54.33], Durazno: [-33.38, -56.52],
  },
  AR: {
    "Buenos Aires": [-34.603, -58.382], Costanera: [-34.555, -58.4], Tigre: [-34.425, -58.58], "La Plata": [-34.921, -57.955],
    "Punta Lara": [-34.81, -57.97], "Mar del Plata": [-38.0, -57.55], Pinamar: [-37.11, -56.86], "San Clemente": [-36.36, -56.72],
    Rosario: [-32.947, -60.64], Córdoba: [-31.42, -64.188], Mendoza: [-32.89, -68.845], "San Juan": [-31.537, -68.536],
    Salta: [-24.789, -65.41], Jujuy: [-24.185, -65.3], Tucumán: [-26.82, -65.22], "La Quiaca": [-22.11, -65.595],
    Posadas: [-27.368, -55.9], "Puerto Iguazú": [-25.6, -54.575], Corrientes: [-27.47, -58.835], Formosa: [-26.185, -58.175],
    Clorinda: [-25.285, -57.72], "Paso de los Libres": [-29.713, -57.088], "Monte Caseros": [-30.253, -57.637],
    Federación: [-30.98, -57.92], Concordia: [-31.393, -58.02], "Costanera de Concordia": [-31.4, -58.0],
    "Puerto Yeruá": [-31.53, -58.01], Colón: [-32.223, -58.14], "Concepción del Uruguay": [-32.485, -58.232],
    Gualeguaychú: [-33.01, -58.517], Ñandubayzal: [-33.07, -58.39], Neuquén: [-38.95, -68.06], Bariloche: [-41.133, -71.31],
    "El Calafate": [-50.34, -72.27], "Río Gallegos": [-51.62, -69.22], Ushuaia: [-54.8, -68.3], "Comodoro Rivadavia": [-45.86, -67.48],
  },
  other: {
    "Porto Alegre": [-30.03, -51.23], Livramento: [-30.885, -55.53], Pelotas: [-31.77, -52.34], Jaguarão: [-32.56, -53.37],
    Uruguaiana: [-29.757, -57.07], Floripa: [-27.59, -48.55], "São Paulo": [-23.55, -46.63], "Foz do Iguaçu": [-25.54, -54.58],
    Asunción: [-25.28, -57.63], Encarnación: [-27.33, -55.865], "Santiago de Chile": [-33.45, -70.67], "Punta Arenas": [-53.16, -70.91],
    Tarija: [-21.53, -64.73], Madrid: [40.42, -3.7], Miami: [25.76, -80.19],
  },
};

for (const [country, places] of Object.entries(CASES)) {
  test(`countryAt: ${country}`, () => {
    for (const [place, [lat, lng]] of Object.entries(places)) assert.equal(countryAt(lat, lng), country, place);
  });
}
