export const eventColors = {
  blue: { label: "Blau", background: "#2c5098", accent: "#5888ef" },
  teal: { label: "Türkis", background: "#22695f", accent: "#29b69e" },
  violet: { label: "Violett", background: "#65469a", accent: "#a076ed" },
  amber: { label: "Orange", background: "#8a5020", accent: "#ee993d" },
  red: { label: "Rot", background: "#8a3547", accent: "#e56078" }
} as const;

export type EventColor = keyof typeof eventColors;

export function readEventColor(value: unknown): EventColor | null {
  return typeof value === "string" && Object.hasOwn(eventColors, value) ? value as EventColor : null;
}
