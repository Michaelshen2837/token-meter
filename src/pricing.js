export const autoReviewRates = {'codex-auto-review':[0,0,0,0]};

export function estimateCost(rate, input, cached, written, output, breakdown) {
  if (!rate) return null;
  const regular = (input-cached-written)*rate[0];
  const hit = cached*rate[1], write = written*rate[2], out = output*rate[3];
  if (breakdown) {
    breakdown[0]+=regular/1e6;
    breakdown[1]+=hit/1e6;
    breakdown[2]+=write/1e6;
    breakdown[3]+=out/1e6;
  }
  return (regular+hit+write+out)/1e6;
}
