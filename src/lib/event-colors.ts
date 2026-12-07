export const eventColors = {
  blue: { label: "Blau", background: "#2c5098" },
  teal: { label: "Türkis", background: "#22695f" },
  violet: { label: "Violett", background: "#65469a" },
  amber: { label: "Orange", background: "#8a5020" },
  red: { label: "Rot", background: "#8a3547" }
} as const;

export type EventColor = keyof typeof eventColors;

export function readEventColor(value: unknown): EventColor | null {
  return typeof value === "string" && Object.hasOwn(eventColors, value) ? value as EventColor : null;
}
