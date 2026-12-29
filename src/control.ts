import { useSyncExternalStore } from 'react'
import type { Vector4 } from 'three'

// The clock lives in index.html, because the first picture needs it before this file arrives.
declare global {
  /** Clock hours to dial hours: 6 is sunrise, 12 noon and 18 sunset, whatever the season. */
  function toDial(hour: number): number
  function toClock(dial: number): number
  function clockHour(): number
  /** Days since the start of 1970, by the calendar on the wall. */
  function today(): number
  function sunTimes(): [rise: number, set: number]
  function showStill(dial: number): void
}
const now = toDial(clockHour())

// What the visitor is doing. The page writes here, the scene reads it every frame.
export const control = {
  day: now, // where the light is now, in dial hours
  target: now, // where the clock or the visitor wants it
  held: false, // the visitor has moved the hour: the clock no longer does
  dragging: false,
  drawing: false,
  holding: false,
  holdX: 0,
  presses: 0,
  hover: '' as '' | 'sky' | 'sea' | 'sand',
  sound: false,
  waveUsed: false, // the hint goes once it has done its job
  // what the scene tells the rest: wave time, and the waves the visitor raised (number, x, strength, spread)
  time: 0,
  raised: [] as Vector4[],
  sunAt: [0, 0], // where the sun and the moon are in the picture, in pixels. For tests
  moonAt: [0, 0],
}
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function setDay(v: number) {
  control.target = ((v % 24) + 24) % 24
  control.held = true
  emit()
}
setInterval(() => {
  if (control.held) return
  control.target = toDial(clockHour())
  emit()
}, 15000)
export function hold(on: boolean, x = 0) {
  if (on === control.holding) return
  control.holding = on
  if (on) {
    control.holdX = x
    control.presses++
  } else control.waveUsed = true
  emit()
}
export function toggleSound() {
  control.sound = !control.sound
  emit()
}
export function setHover(h: typeof control.hover) {
  if (h === control.hover) return
  control.hover = h
  emit()
}
export function setDragging(on: boolean) {
  control.dragging = on
  emit()
}
export function setDrawing(on: boolean) {
  if (on === control.drawing) return
  control.drawing = on
  emit()
}
export const subscribe = (f: () => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}
export const useControl = <T extends string | number | boolean>(pick: (c: typeof control) => T) =>
  useSyncExternalStore(subscribe, () => pick(control))
