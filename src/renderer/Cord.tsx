import type { Profile } from '../shared/calibration'

/** A plumb line: the weight hangs lower as you slouch. */
export function Cord({ score, profile }: { score: number | null; profile: Profile | null }) {
  const at = (value: number) => ({ '--at': value / 100 }) as React.CSSProperties
  return (
    <div
      className="cord"
      data-idle={score === null}
      {...(score === null
        ? { 'aria-hidden': true }
        : {
            role: 'meter',
            'aria-label': 'Slouch score',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(score)
          })}
    >
      {profile && (
        <>
          <span className="mark" style={at(0)}>
            Upright
          </span>
          <span className="mark" style={at(profile.slouchEnter)}>
            Slouch
          </span>
        </>
      )}
      <div className="bob" style={at(score ?? 0)}>
        <svg viewBox="0 0 28 46" aria-hidden="true">
          <path d="M11 0h6v6h7l3 8q0 14-13 32Q1 28 1 14l3-8h7z" />
        </svg>
        {score !== null && <b>{Math.round(score)}</b>}
      </div>
    </div>
  )
}
