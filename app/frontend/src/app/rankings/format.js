export const rings = value => value === null || value === undefined ? '—' : (value / 10).toFixed(1);
