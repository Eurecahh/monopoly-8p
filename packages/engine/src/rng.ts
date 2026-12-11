export function nextRandom(rngState: number): { rngState: number; value: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0
  let bits = Math.imul(nextState ^ (nextState >>> 15), nextState | 1)
  bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61)
  return { rngState: nextState, value: ((bits ^ (bits >>> 14)) >>> 0) / 0x100000000 }
}

export function randomInt(rngState: number, upperExclusive: number): { rngState: number; value: number } {
  const next = nextRandom(rngState)
  return { rngState: next.rngState, value: Math.floor(next.value * upperExclusive) }
}
