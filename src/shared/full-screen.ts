interface Box {
  x: number
  y: number
  width: number
  height: number
}
export interface WindowInfo extends Box {
  front: boolean
  menuBar: boolean
}

/**
 * True if the front app fills a display edge to edge, or fills its width where the menu bar is gone.
 * The second case is full screen on a notched Mac, which leaves a strip beside the camera.
 */
export function coversDisplay(windows: WindowInfo[], displays: Box[]): boolean {
  return displays.some((d) => {
    const menuBar = windows.some((w) => w.menuBar && w.x === d.x && w.y === d.y)
    return windows.some(
      (w) =>
        w.front &&
        w.x === d.x &&
        w.width === d.width &&
        (w.height === d.height || (!menuBar && w.y + w.height === d.y + d.height))
    )
  })
}
