import { Color, Vector3 } from 'three'

// Painted moments of the day, in dial hours (6 sunrise, 12 noon, 18 sunset). Everything in between is a blend, so
// neither the clock nor a hand on the sky ever makes it jump. Night and noon last: they have two hours each.
// skyLow is the horizon on the side of the sun, skyFar the one across from it.
const HOURS = [3.8, 5.1, 6.2, 8, 10, 14, 16.6, 18, 19, 20.2]
const DAY = {
  //            night      dawn       sunrise    morning    midday     golden     sunset     dusk
  sun: ['#a9bdf6', '#ffb6a0', '#ff9d5e', '#ffe2a8', '#fff6df', '#ffbe78', '#ff8048', '#d98fb0'],
  amb: ['#2f4490', '#4a58ac', '#7a86d8', '#8f9fe0', '#93a6e2', '#7d7ad6', '#4e3c96', '#3d4397'],
  shallow: ['#3a7fae', '#7fa6cf', '#a9d4d4', '#7ce4d6', '#5fe8d2', '#86cfcb', '#c678a4', '#6f7fc4'],
  mid: ['#16457f', '#3f6cad', '#4a97bf', '#249fb4', '#1096ac', '#2f86b4', '#7c3a88', '#3a4a9a'],
  deep: ['#0a1c48', '#182f72', '#2b4c99', '#0d4c86', '#04457e', '#283f96', '#2b1a5c', '#141f5c'],
  glow: ['#5fb9dc', '#9fc4ea', '#bfeadf', '#74efd4', '#54f0cc', '#8fe8d8', '#f8648f', '#9a9ae6'],
  foam: ['#cbdaf8', '#e6e2f2', '#fff0e6', '#fffdf8', '#ffffff', '#ffeede', '#ffc3b8', '#e3cfe6'],
  foamShade: ['#5a76b6', '#7583bf', '#a3a5d8', '#98c0e2', '#8fc3e6', '#ad9bd4', '#8a549f', '#6a62ac'],
  sand: ['#7083b4', '#8a7e9c', '#d8ae98', '#d8bd94', '#d2b98f', '#d8ae90', '#a2647a', '#76628e'],
  sandDark: ['#212d5c', '#474671', '#85708a', '#a89178', '#b5a285', '#93727a', '#523156', '#372f63'],
  skyTop: ['#070d30', '#1b2f74', '#3f63b8', '#2a6cbc', '#0a57ae', '#4b55b8', '#2b2a86', '#101a52'],
  skyMid: ['#13255e', '#5a74bc', '#8ea6dc', '#55aee0', '#2f9fdc', '#a98fcf', '#8f479c', '#3b4596'],
  skyLow: ['#33539a', '#f2b0a4', '#ffb58e', '#dbeee8', '#a9e6ee', '#ffc39b', '#ff7a58', '#e58a86'],
  skyFar: ['#2b478c', '#8d8fc4', '#c3a9cf', '#a9d8ee', '#9adcee', '#b9b4dc', '#9a6bb0', '#4d569c'],
  cloud: ['#6079b4', '#d6a9bd', '#ffd9cc', '#ffffff', '#ffffff', '#ffdcc4', '#ff7d7a', '#b98fb8'],
  cloudShade: ['#22346e', '#56609f', '#a99fd0', '#9cc0e4', '#86b8e2', '#b592cc', '#7a2f78', '#3c3c82'],
  land: ['#172654', '#3a4583', '#6a70b4', '#4a80bb', '#3a78b4', '#7560b0', '#5a2768', '#2b2c66'],
} as const
// extra stops where a straight blend would turn grey: the afternoon, and the way from golden hour to sunset
const EXTRA: Partial<Record<PaletteName, [number, string]>> = {
  shallow: [17.2, '#93a4e0'],
  mid: [17.2, '#4a62bc'],
  glow: [17.2, '#8fb0ff'],
  skyTop: [15.4, '#2a63bf'],
  skyMid: [15.4, '#6cb0e0'],
  skyLow: [15.4, '#ffe6b8'],
  cloudShade: [15.4, '#9db4dc'],
}

export type PaletteName = keyof typeof DAY
const names = Object.keys(DAY) as PaletteName[]
const stops = Object.fromEntries(
  names.map((n) => {
    const [night, dawn, sunrise, morning, midday, golden, sunset, dusk] = DAY[n].map((h) => new Color(h))
    const list = [night, dawn, sunrise, morning, midday, midday, golden, sunset, dusk, night].map((c, i) => [HOURS[i], c] as [number, Color])
    const extra = EXTRA[n]
    if (extra) list.push([extra[0], new Color(extra[1])])
    return [n, list.sort((a, b) => a[0] - b[0])]
  }),
) as Record<PaletteName, [number, Color][]>

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/** Shared by reference with every material. */
export const palette = {
  ...(Object.fromEntries(names.map((n) => ['c_' + n, { value: new Color() }])) as Record<
    string,
    { value: Color }
  >),
}
export const light = {
  uSol: { value: new Vector3(0, 1, 0) }, // where the sun really is, below the horizon at night
  uLuna: { value: new Vector3(0, -1, 0) }, // and the moon
  uSun: { value: new Vector3(0, 1, 0) }, // where the light that shapes things comes from: sun, moon or bright sky
  uDisc: { value: new Vector3(0, 1, 0) }, // the sun or the moon, whichever shines straight on the water
  uBeam: { value: 1 }, // how strongly it does: 0 while the mountains or the horizon hide it
  uKey: { value: new Vector3(0, 1, 0) }, // the sun or the moon as the clouds see it: they catch the sun a while longer than the beach
  uKeyBeam: { value: 1 },
  uGlow: { value: 1 }, // the glow the sun leaves in the sky, also from behind the mountains
  uDay: { value: 0 }, // how low the light is: 0 midday, 0.5 golden hour, 1 from sunset to sunrise
  uNight: { value: 0 }, // 1 when it is fully dark
  uMoon: { value: 0 }, // how much of the moon shows. Its phase follows from uSol and uLuna
}

/** Straight lines through a list of points. */
export const along = (points: number[][], x: number) => {
  const next = points.findIndex((p) => p[0] > x)
  const i = next < 0 ? points.length - 1 : Math.max(next, 1)
  const [[a, p], [b, q]] = [points[i - 1], points[i]]
  return p + (q - p) * Math.min(Math.max((x - a) / (b - a), 0), 1)
}
/** From noon to noon, 12 to 36, so a night is one piece: sunset at 18, sunrise at 30. */
export const fromNoon = (dial: number) => (dial < 12 ? dial + 24 : dial)

export function setPalette(dial: number) {
  for (const n of names) {
    const list = stops[n]
    const i = list.findIndex((s) => s[0] > dial)
    const c = palette['c_' + n].value
    if (i < 1) c.copy(list[0][1])
    else c.copy(list[i - 1][1]).lerp(list[i][1], smooth(list[i - 1][0], list[i][0], dial))
  }
  const e = fromNoon(dial)
  light.uDay.value = along([[12, 0], [16.6, 0.5], [18, 1], [29.6, 1], [30.4, 0.8], [32, 0.25], [34, 0]], e)
  light.uNight.value = smooth(18.5, 19.9, e) * (1 - smooth(28.1, 29.5, e))
  light.uGlow.value = 1 - smooth(18.5, 20, e) * (1 - smooth(28, 29.5, e))
}

export const paletteGLSL =
  names.map((n) => `uniform vec3 c_${n};`).join('\n') +
  '\nuniform vec3 uSun, uDisc, uSol, uLuna; uniform float uDay, uNight, uBeam, uGlow, uMoon;\n'
