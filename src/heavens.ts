// Where the sun and the moon really are over Fuengirola, worked out here from the date and the hour alone.
//
// Compass: the picture is squared on the castle, because the castle and the town are what one steers by. From Santa
// Amalia beach the castle stands at 208 degrees; in the scene it is at yaw 73. So yaw = bearing - 135, and the middle of
// the picture looks at 197 degrees, south-south-west. The price of the bend in the shore is paid by the waterline: it runs
// at 225 degrees here, and at 200 in reality.
import { Vector3 } from 'three'
import { along, smooth } from './palette'

const RAD = Math.PI / 180
const LAT = 36.54 * RAD
const LON = -4.62
const CASTLE = 208 - 73
/** What they go down behind, in degrees above the horizon at each yaw: sea, castle hill, mountains. */
const SKYLINE = [[-180, 5], [-125, 4], [-105, 0], [64, 0], [70, 3], [77, 3], [80, 4], [86, 7], [92, 8], [101, 8], [112, 5], [180, 5]]

const sin = (deg: number) => Math.sin(deg * RAD)
const cos = (deg: number) => Math.cos(deg * RAD)

/** Points `out` at something of a given declination, `turn` degrees past south. Says how much of it clears the skyline. */
function place(tilt: number, turn: number, near: number, out: Vector3) {
  let height = Math.asin(Math.sin(LAT) * Math.sin(tilt) + Math.cos(LAT) * Math.cos(tilt) * cos(turn)) / RAD
  const bearing = Math.atan2(sin(turn), cos(turn) * Math.sin(LAT) - Math.tan(tilt) * Math.cos(LAT)) / RAD + 180
  height -= near * cos(height)
  if (height > -1.5) height += 0.017 / Math.tan((height + 10.3 / (height + 5.11)) * RAD) // the air lifts it a little near the horizon
  const yaw = ((bearing - CASTLE + 540) % 360) - 180
  out.set(sin(yaw) * cos(height), sin(height), -cos(yaw) * cos(height))
  const edge = along(SKYLINE, yaw)
  return smooth(edge - 0.8, edge + 0.8, height)
}

/** The sun at a clock hour of today. The same sums as sunTimes() in index.html, so both agree on when it rises. */
export function placeSun(hour: number, out: Vector3) {
  const [rise, set] = sunTimes()
  const n = today() - Date.UTC(new Date(today() * 864e5).getUTCFullYear(), 0, 0) / 864e5
  return place(0.4091 * sin((360 * (n - 81)) / 365), (hour - (rise + set) / 2) * 15, 0, out)
}

/**
 * The moon, `hours` after the start of 1970 by the clock of Fuengirola. Short series of the Astronomical Almanac, good to
 * about a third of a degree. Returns how much of it clears the skyline and how much of its face is lit.
 */
export function placeMoon(hours: number, out: Vector3) {
  const [rise, set] = sunTimes()
  const summer = (rise + set) / 2 > 13.8 ? 2 : 1
  const d = (hours - summer) / 24 - 10957.5 // days since noon on 1 January 2000
  const T = d / 36525
  const l =
    218.32 + 481267.881 * T + 6.29 * sin(135 + 477198.87 * T) - 1.27 * sin(259.3 - 413335.36 * T) + 0.66 * sin(235.7 + 890534.22 * T) +
    0.21 * sin(269.9 + 954397.74 * T) - 0.19 * sin(357.5 + 35999.05 * T) - 0.11 * sin(186.5 + 966404.03 * T)
  const b = 5.13 * sin(93.3 + 483202.02 * T) + 0.28 * sin(228.2 + 960400.89 * T) - 0.28 * sin(318.3 + 6003.15 * T) - 0.17 * sin(217.6 - 407332.21 * T)
  const sun = 280.46 + 0.9856474 * d + 1.915 * sin(357.53 + 0.9856003 * d)
  const e = 23.439
  const right = Math.atan2(sin(l) * cos(e) - Math.tan(b * RAD) * sin(e), cos(l)) / RAD
  const tilt = Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l))
  const clear = place(tilt, 280.46062 + 360.98564737 * d + LON - right, 0.95, out)
  return [clear, (1 - cos(b) * cos(l - sun)) / 2] as const
}
