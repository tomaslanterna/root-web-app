import { test } from "node:test";
import assert from "node:assert/strict";
import { submissionDateLabel, submissionTicketUrl } from "./eventSubmissionForm.ts";

test("la fecha se muestra corta y no se corre de día", () => {
  assert.equal(submissionDateLabel("2026-12-27"), "Dom 27 dic");
  assert.equal(submissionDateLabel("2027-01-01"), "Vie 1 ene");
  assert.equal(submissionDateLabel(""), "");
});

test("al link sin esquema se le agrega https; lo demás queda igual", () => {
  assert.equal(submissionTicketUrl(" venti.com.uy/colyn "), "https://venti.com.uy/colyn");
  assert.equal(submissionTicketUrl("https://venti.com.uy/colyn"), "https://venti.com.uy/colyn");
  assert.equal(submissionTicketUrl("http://x.com"), "http://x.com");
  assert.equal(submissionTicketUrl("@flama"), "@flama");
  assert.equal(submissionTicketUrl("en puerta"), "en puerta");
  assert.equal(submissionTicketUrl(""), "");
});
