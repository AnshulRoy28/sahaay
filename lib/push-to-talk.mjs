/** A single Space hold owns one recording, even across key-repeat and focus loss. */
export function createPushToTalk({ start, stop, cancel, enabled = () => true }) {
  let held = false;
  const space = event => event.code === "Space" || event.key === " " || event.key === "Spacebar";
  const editable = event => !!event.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
  return {
    keyDown(event) {
      if (!space(event) || editable(event) || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (held || event.repeat || !enabled()) return;
      held = true;
      start();
    },
    keyUp(event) {
      if (!space(event) || !held) return;
      event.preventDefault(); held = false; stop();
    },
    cancel() { if (!held) return; held = false; cancel(); },
  };
}
