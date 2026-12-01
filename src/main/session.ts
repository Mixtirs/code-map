// Which repo is on screen and which AI run is current. Kept free of Electron
// so the ordering rules can be tested.
export interface Runner {
  cancel(): void
}

export class Session<R, Run extends Runner> {
  current: R | null = null
  runner: Run | null = null
  private generation = 0

  // Start a new load: stop any AI run and hand back this load's generation.
  begin(): number {
    this.cancelRunner()
    return ++this.generation
  }

  // gen is unused until Task 9.
  finish(_gen: number, result: R): void {
    this.current = result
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
}
