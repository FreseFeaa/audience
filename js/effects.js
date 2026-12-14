export function getEffectPresentation(change) {
  if (!change || change.delta === 0) return null;
  return {
    direction: change.delta > 0 ? "positive" : "negative",
    symbol: change.delta > 0 ? "+" : "−",
    intensity: Math.abs(change.delta) === 2 ? "big" : "small"
  };
}
