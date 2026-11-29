// Circular phase dial: target, actual and tolerance arc, with the deviation in words.
import type { AppState } from '../state'
import { deviations } from '../twin/session'
import { prepare } from './plot'

const live = (s: AppState) => s.session.status === 'ready' || s.session.status === 'running'

export function dialText(s: AppState): string {
  const { tolCep } = s.session.record.controls
  if (!live(s)) return `No measured phase. Tolerance ±${tolCep}°.`
  const { cep } = deviations(s.session)
  const sign = cep > 0 ? '+' : ''
  return `CEP deviation ${sign}${cep.toFixed(1)}°, ${Math.abs(cep) <= tolCep ? 'within' : 'outside'} the ±${tolCep}° tolerance.`
}

export function drawDial(c: HTMLCanvasElement, s: AppState): void {
  const { ctx, width, height, color } = prepare(c)
  const { targetCep, tolCep } = s.session.record.controls
  const cx = width / 2, cy = height / 2, radius = Math.max(10, Math.min(width, height) / 2 - 24)
  const angle = (deg: number) => ((deg - 90) * Math.PI) / 180 // 0° at the top, clockwise
  const ray = (deg: number, length: number, token: string, dash: number[], size: number) => {
    ctx.strokeStyle = color(token); ctx.lineWidth = size; ctx.setLineDash(dash)
    ctx.beginPath(); ctx.moveTo(cx, cy)
    ctx.lineTo(cx + length * Math.cos(angle(deg)), cy + length * Math.sin(angle(deg))); ctx.stroke(); ctx.setLineDash([])
  }
  ctx.strokeStyle = color('var(--edge)'); ctx.lineWidth = 1
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, 7); ctx.stroke()
  ctx.fillStyle = color('var(--text-2)'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (const deg of [0, 90, 180, -90])
    ctx.fillText(`${deg}°`, cx + (radius + 13) * Math.cos(angle(deg)), cy + (radius + 13) * Math.sin(angle(deg)))
  ctx.strokeStyle = color('var(--predicted)'); ctx.lineWidth = 7; ctx.globalAlpha = 0.45
  ctx.beginPath(); ctx.arc(cx, cy, radius - 4, angle(targetCep - tolCep), angle(targetCep + tolCep)); ctx.stroke(); ctx.globalAlpha = 1
  ray(targetCep, radius, 'var(--predicted)', [5, 3], 2)
  if (live(s)) ray(s.session.actualCep, radius - 10, 'var(--measured)', [], 3)
}
