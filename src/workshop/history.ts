import type { RobotBlueprint } from '../shared'

/** Committed snapshots are immutable. Pointer drags update a separate ghost
 * until pointerup, so one gesture always corresponds to one undo. */
export class History {
  private entries: RobotBlueprint[]
  private at = 0
  constructor(initial: RobotBlueprint) {
    this.entries = [initial]
  }
  get current() {
    return this.entries[this.at]
  }
  get canUndo() {
    return this.at > 0
  }
  get canRedo() {
    return this.at < this.entries.length - 1
  }
  undo() {
    if (this.canUndo) this.at--
    return this.current
  }
  redo() {
    if (this.canRedo) this.at++
    return this.current
  }
  push(bp: RobotBlueprint) {
    if (bp !== this.current) {
      this.entries = this.entries.slice(0, this.at + 1)
      this.entries.push(bp)
      if (this.entries.length > 80) this.entries.shift()
      this.at = this.entries.length - 1
    }
    return this.current
  }
}
