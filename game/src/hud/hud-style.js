// Shared HUD design tokens: chart-slate panels, chalk text, one signal-orange accent for the next
// gate, sea glass for confirmations, beacon red for warnings. B612 for every number and label.

export const COLOURS = Object.freeze({
  panel: 'rgba(19, 33, 44, 0.8)',
  solid: '#13212c',
  chalk: '#f2efe6',
  haze: '#a9b6bf',
  orange: '#ff7a2e',
  seaGlass: '#8fd3c7',
  red: '#ff5a4e',
  outline: 'rgba(12, 21, 28, 0.85)',
});

export const FONT = Object.freeze({
  value: (px) => `700 ${px}px B612, "Segoe UI", system-ui, sans-serif`,
  label: (px) => `700 ${px}px B612, "Segoe UI", system-ui, sans-serif`,
  body: (px) => `400 ${px}px B612, "Segoe UI", system-ui, sans-serif`,
  title: (px) => `800 ${px}px "Big Shoulders Stencil Display", B612, system-ui, sans-serif`,
});

/** Traces a rounded rectangle path. */
export function roundedRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Text with a thin dark outline, for marks drawn straight over the world (FPV, bracket labels). */
export function outlinedText(g, text, x, y, colour, outlineWidth) {
  g.lineJoin = 'round';
  g.lineWidth = outlineWidth;
  g.strokeStyle = COLOURS.outline;
  g.strokeText(text, x, y);
  g.fillStyle = colour;
  g.fillText(text, x, y);
}
