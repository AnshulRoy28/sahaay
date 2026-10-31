import { test } from "node:test";
import assert from "node:assert/strict";
import { createPushToTalk } from "../lib/push-to-talk.mjs";
import { mergeLocalEnv } from "../scripts/local-env.mjs";
import { parseEnv } from "node:util";

function setup() {
  const calls = [];
  const keyboard = createPushToTalk({ start: () => calls.push("start"), stop: () => calls.push("stop"), cancel: () => calls.push("cancel") });
  const event = (overrides = {}) => ({ code: "Space", key: " ", repeat: false, preventDefault() { calls.push("prevent"); }, ...overrides });
  return { calls, keyboard, event };
}
test("one Space hold starts and submits once despite repeat keydowns", () => {
  const { keyboard, event, calls } = setup();
  keyboard.keyDown(event()); keyboard.keyDown(event({ repeat: true })); keyboard.keyDown(event());
  keyboard.keyUp(event()); keyboard.keyUp(event());
  assert.deepEqual(calls.filter(x => x !== "prevent"), ["start", "stop"]);
});
test("focus loss discards the hold; a late keyup never submits it", () => {
  const { keyboard, event, calls } = setup();
  keyboard.keyDown(event()); keyboard.cancel(); keyboard.keyUp(event());
  assert.deepEqual(calls.filter(x => x !== "prevent"), ["start", "cancel"]);
  keyboard.keyDown(event()); keyboard.keyUp(event());
  assert.deepEqual(calls.filter(x => x !== "prevent"), ["start", "cancel", "start", "stop"]);
});
test("Space in an input, modified shortcut, or disabled state cannot record", () => {
  const { keyboard, event, calls } = setup();
  keyboard.keyDown(event({ target: { closest: () => ({}) } }));
  keyboard.keyDown(event({ ctrlKey: true })); keyboard.keyDown(event({ code: "Enter", key: "Enter" }));
  const disabled = createPushToTalk({ start: () => calls.push("start"), stop() {}, cancel() {}, enabled: () => false });
  disabled.keyDown(event()); disabled.keyUp(event());
  assert.deepEqual(calls.filter(x => x !== "prevent"), []);
});
test("Space release is forwarded while microphone permission is still pending", () => {
  const { keyboard, event, calls } = setup();
  keyboard.keyDown(event()); keyboard.keyUp(event());
  assert.deepEqual(calls.filter(x => x !== "prevent"), ["start", "stop"]);
});
test(".env overrides supported local Worker keys without copying browser-prefixed variables", () => {
  const result = parseEnv(mergeLocalEnv('OPENROUTER_API_KEY="existing"\nOTHER_SETTING=keep', 'OPENROUTER_API_KEY="test-value"\nSARVAM_API_KEY=test-speech\nVITE_SECRET=must-not-copy'));
  assert.equal(result.OPENROUTER_API_KEY, "test-value"); assert.equal(result.SARVAM_API_KEY, "test-speech");
  assert.equal(result.OTHER_SETTING, "keep"); assert.equal(result.VITE_SECRET, undefined);
});
