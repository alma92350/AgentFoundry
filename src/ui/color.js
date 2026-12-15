// Colour maths for the palette checks (contrast ratio and colour-vision-deficiency simulation). Pure.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const unlin = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export const luminance = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// Machado et al. (2009), severity 1.0, applied in linear RGB.
export const CVD = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const clamp = (v) => Math.min(1, Math.max(0, v));
export function simulate(h, kind) {
  const rgb = hex(h).map(lin);
  const out = kind === 'greyscale' ? (() => { const y = luminance(h); return [y, y, y]; })() : CVD[kind].map((row) => row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]);
  return out.map((c) => Math.round(clamp(unlin(clamp(c))) * 255));
}

// CIE76 colour difference in Lab (D65).
export function lab(rgb255) {
  const [r, g, b] = rgb255.map((v) => lin(v / 255));
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export function deltaE(a, b, kind = null) {
  const pa = kind ? simulate(a, kind) : hex(a).map((v) => Math.round(v * 255));
  const pb = kind ? simulate(b, kind) : hex(b).map((v) => Math.round(v * 255));
  const [l1, a1, b1] = lab(pa), [l2, a2, b2] = lab(pb);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
