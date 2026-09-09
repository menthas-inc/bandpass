// One string per key press, the shape the shortcuts store keeps and the options page shows.

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "OS", "AltGraph", "CapsLock", "Fn"]);
const NAMED = /^[A-Z][A-Za-z0-9]{1,19}$/;

/** "Shift+ArrowLeft", "Space", "A", "5"; null for a bare modifier or a key with no name. */
export function describeKey(e: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey">): string | null {
  const k = e.key;
  if (!k || MODIFIERS.has(k) || k === "Dead" || k === "Unidentified") return null;
  let name: string;
  if (k === " " || k === "Spacebar") name = "Space";
  else if (k.length === 1) { name = k.toUpperCase(); if (!/^[A-Z0-9]$/.test(name)) return null; }
  else if (NAMED.test(k)) name = k;
  else return null;
  const mods = [e.ctrlKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : "", e.metaKey ? "Meta" : ""].filter(Boolean);
  return [...mods, name].join("+");
}

const GLYPHS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Meta: "⌘", Escape: "Esc" };

/** How a binding reads on the options page: "Shift + →". */
export function labelKey(binding: string): string {
  return binding.split("+").map((part) => GLYPHS[part] ?? part).join(" + ");
}
