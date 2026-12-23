import assert from "node:assert/strict";
import test from "node:test";
import { crewLeaderLabel, mainCrewRank, mosaicMembers } from "./crewCards.ts";

test("líder: el que manda el backend, o vos si tu puesto es el primero", () => {
  const topMember = { userId: "a", username: "santi.dj", steps: 10 };
  assert.equal(crewLeaderLabel({ topMember, userRank: 6, totalSteps: 20 }, "me"), "santi.dj");
  assert.equal(crewLeaderLabel({ topMember, userRank: 1, totalSteps: 20 }, "a"), "vos");
  assert.equal(crewLeaderLabel({ userRank: 1, totalSteps: 20 }, "me"), "vos");
});

test("líder: sin el dato o sin pasos no se inventa", () => {
  assert.equal(crewLeaderLabel({ userRank: 6, totalSteps: 20 }, "me"), null);
  // Sin pasos todos empatan en el puesto 1.
  assert.equal(crewLeaderLabel({ userRank: 1, totalSteps: 0 }, "me"), null);
  assert.equal(crewLeaderLabel({ topMember: { userId: "a", username: "a", steps: 0 }, totalSteps: 0 }, "me"), null);
});

test("crew principal: la que más pasos suma, con tu puesto", () => {
  const crews = [
    { name: "Ezequielitos", totalSteps: 1710, userRank: 1 },
    { name: "Keteneahí", totalSteps: 155479, userRank: 6 },
    { name: "Sin puesto", totalSteps: 999999, userRank: 0 },
  ];
  assert.deepEqual(mainCrewRank(crews), { rank: 6, crewName: "Keteneahí" });
  assert.equal(mainCrewRank([{ name: "Nueva", totalSteps: 0, userRank: 1 }]), null);
  assert.equal(mainCrewRank([]), null);
});

test("mosaico: hasta 4, primero los que tienen foto", () => {
  const m = (userId, avatarUrl) => ({ userId, avatarUrl });
  const picked = mosaicMembers([m("1"), m("2", "x"), m("3", null), m("4", "x"), m("5")]);
  assert.deepEqual(picked.map((member) => member.userId), ["2", "4", "1", "3"]);
  assert.deepEqual(mosaicMembers(undefined), []);
});
