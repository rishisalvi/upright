import { Pixels } from './Spring'

// One character per pixel: # the button's text color, o orange.
const ICONS = {
  calibrate: ['###...###', '#.......#', '#..ooo..#', '..o...o..', '..o.o.o..', '..o...o..', '#..ooo..#', '#.......#', '###...###'],
  desk: ['#########', '#.......#', '#.oo....#', '#.oooo..#', '#.......#', '#########', '...###...', '..#####..', '.........'],
  history: ['.........', '......oo.', '......oo.', '...oo.oo.', '...oo.oo.', 'oo.oo.oo.', 'oo.oo.oo.', '#########', '.........'],
  settings: ['..oo.....', '##oo#####', '..oo.....', '.....oo..', '#####oo##', '.....oo..', '.oo......', '#oo######', '.oo......']
}

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 9 9" aria-hidden="true">
      <Pixels rows={ICONS[name]} x={0} y={0} />
    </svg>
  )
}
