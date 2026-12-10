// The palette tokens. styles.css must carry the same values (a test checks it).
export const PALETTE = {
  default: { ink: '#1B1F24', paper: '#F6F4EF', inside: '#E3EEF6', outside: '#F5E9DF', untrusted: '#D55E00', restricted: '#0072B2', normal: '#8A9099', egress: '#CC79A7', ok: '#009E73', cost: '#E69F00', muted: '#4A525C' },
  contrast: { ink: '#000000', paper: '#FFFFFF', inside: '#FFFFFF', outside: '#FFFFFF', untrusted: '#8F3B00', restricted: '#00508A', normal: '#595959', egress: '#8E3A74', ok: '#00694D', cost: '#A67C00', muted: '#000000' },
};
// Colours that mean something and must stay apart for every viewer (each also has a shape or glyph).
export const SEMANTIC = ['untrusted', 'restricted', 'egress', 'ok', 'cost'];
