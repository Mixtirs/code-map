// Start-up logic for the splash window, kept free of Electron so it can be tested.

import type { Prefs } from '../shared/types'

export type RevealReason = 'ready' | 'timeout'

/**
 * Waits for two things before the main window is shown: the window has painted
 * (Electron's ready-to-show) and React has rendered with the saved settings
 * (the "app:ready" signal). If that never happens, reveals anyway after timeoutMs.
 * onReveal runs exactly once.
 */
export function startupGate(opts: { timeoutMs: number; onReveal: (why: RevealReason) => void }) {
  let painted = false
  let rendered = false
  let done = false
  const finish = (why: RevealReason) => {
    if (done) return
    done = true
    clearTimeout(timer)
    opts.onReveal(why)
  }
  const check = () => painted && rendered && finish('ready')
  const timer = setTimeout(() => finish('timeout'), opts.timeoutMs)
  return {
    painted() {
      painted = true
      check()
    },
    rendered() {
      rendered = true
      check()
    },
    cancel() {
      done = true
      clearTimeout(timer)
    }
  }
}

/** What the splash page needs to know: animate or not (Settings > Motion), and which theme. */
export function splashQuery(motion: Prefs['motion'], dark: boolean) {
  return { motion: motion === 'full' ? 'full' : 'static', theme: dark ? 'dark' : 'light' }
}
