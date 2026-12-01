// Which repo is on screen and which AI run is current. Kept free of Electron
// so the ordering rules can be tested.
export interface Runner {
  cancel(): void
}

export class Session<R, Run extends Runner> {
  current: R | null = null
  runner: Run | null = null
  private generation = 0

  // Start a new load and hand back its generation. The AI run keeps going
  // until the load succeeds, so a failed load leaves it alone.
  begin(): number {
    return ++this.generation
  }

  // Only the newest load may replace the repo. Returns false (and changes
  // nothing) when a newer load has started since gen.
  finish(gen: number, result: R): boolean {
    if (gen !== this.generation) return false
    this.cancelRunner()
    this.current = result
    return true
  }

  startRunner(run: Run): Run {
    this.runner?.cancel()
    this.runner = run
    return run
  }

  cancelRunner(): void {
    this.runner?.cancel()
    this.runner = null
  }

  owns(run: Run): boolean {
    return run === this.runner
  }

  // Whether this run's notes and status may still reach the screen.
  isLive(run: Run): boolean {
    return this.owns(run)
  }
}
