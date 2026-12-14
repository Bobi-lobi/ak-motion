import test from "node:test";
import assert from "node:assert/strict";
import { completionAt, encodeReferences, readableReferences, replaceCompletion } from "../src/lib/chat-completion.ts";

test("mention at the cursor preserves surrounding text", () => {
  const text = "Hi @Sa, alles klar?";
  const range = completionAt(text, 6);
  assert.equal(range.query, "Sa");
  assert.equal(replaceCompletion(text, range, "@Sara").text, "Hi @Sara, alles klar?");
  assert.equal(completionAt("a@b", 3), null);
  assert.equal(completionAt("@Sara ", 6), null);
});

test("event completion consumes opening and closing brackets", () => {
  for (const token of ["[Ton", "[Ton]", "[[Ton]]", "[]Ton", "[]"]) {
    const range = completionAt(token, token.length);
    assert.equal(range.query, token === "[]" ? "" : "Ton");
    assert.equal(replaceCompletion(token, range, "[Tonprobe]").text, "[Tonprobe] ");
  }
  const text = "[Ton] morgen";
  assert.equal(replaceCompletion(text, completionAt(text, 4), "[Tonprobe]").text, "[Tonprobe] morgen");
});

test("two events survive editing with their original IDs", () => {
  const refs = new Map([["[Probe · Montag]", "first"], ["[Probe · Dienstag]", "second"]]);
  const draft = "[Probe · Montag] und [Probe · Dienstag]";
  const stored = encodeReferences(draft, refs);
  const loaded = new Map();
  assert.equal(readableReferences(stored, loaded), draft);
  assert.deepEqual(loaded, refs);
  assert.equal(readableReferences("[[Probe]]"), "[[Probe]]");
});
