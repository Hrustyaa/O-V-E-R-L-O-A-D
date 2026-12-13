import { createContext, useContext } from 'react'
import type { Stage } from '../render'
import type { Lang, RobotBlueprint } from '../shared'
import type { Term, Translate } from './i18n'
import type { Profile } from './economy'

export type Tab = 'garage' | 'shop' | 'inventory' | 'editor' | 'library' | 'cases'
export interface WorkshopProps {
  stage: Stage
  lang: Lang
  flashes?: boolean
  initial?: Tab
  onExit(): void
  onTest(bp: RobotBlueprint): void
  onFight(bp: RobotBlueprint): void
  onVision?: (vision: boolean, xray: boolean) => void
  onSound?: (id: 'open' | 'reward' | 'buy') => void
}

export interface BayState extends WorkshopProps {
  bp: RobotBlueprint
  profile: Profile
  t: Translate
  tab: Tab
  go: (target: Tab, partType?: string) => void
  partType?: string
  edit: (bp: RobotBlueprint) => void
  notice: (term: Term) => void
  run: (action: (p: Profile) => void, term?: Term) => Promise<boolean>
}
export const BayContext = createContext<BayState | null>(null)
export function useBay() {
  return useContext(BayContext)!
}
