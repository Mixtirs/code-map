import { STOPPED, type AiStatus } from '../../../shared/types'

// Which Claude status lines the side panel shows, and how long "Stopped." stays.

export const STOPPED_HIDE_MS = 2500

const isStopped = (s: AiStatus | null) => s?.state === 'idle' && s.message === STOPPED

export function showStatusText(s: AiStatus | null): boolean {
  return !!s && (s.state === 'error' || s.state === 'done' || isStopped(s))
}

export function autoHideAfter(s: AiStatus | null): number | null {
  return isStopped(s) ? STOPPED_HIDE_MS : null
}
