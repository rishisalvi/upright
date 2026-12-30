const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)

export interface Desk {
  distanceCm: number
  eyeHeightCm: number
  screenTopCm: number
  screenHeightCm: number
}

/** OSHA: the screen's center belongs 15 to 20 degrees below eye level, and its top never above it. */
export function screenAdvice({ distanceCm, eyeHeightCm, screenTopCm, screenHeightCm }: Desk) {
  const topDrop = (degrees: number) => Math.max(0, distanceCm * tan(degrees) - screenHeightCm / 2)
  const [least, most] = [topDrop(15), topDrop(20)]
  const drop = eyeHeightCm - screenTopCm
  const off = drop > most ? drop - most : drop < least ? drop - least : 0
  // Under a centimeter is within the error of a tape measure.
  return { least, most, drop, raiseCm: Math.round(off) || 0 }
}

/** How far to move, positive for back. */
export function distanceAdvice(cm: number): number {
  return cm < 50 ? Math.ceil(50 - cm) : cm > 100 ? -Math.ceil(cm - 100) : 0
}
