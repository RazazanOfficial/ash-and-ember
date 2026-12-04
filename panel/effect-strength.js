function effectStrength(styles, intensity) {
  const value = Math.min(100, Math.max(1, Number.isFinite(intensity) ? intensity : 56));
  return {
    band: styles.bands.find(band => value <= band.max),
    opacity: 0.20 + 0.008 * value,
    frameMs: Math.round(18 + 0.25 * value),
  };
}

if (typeof module !== 'undefined') module.exports = { effectStrength };
