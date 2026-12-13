import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Box,
  ChevronRight,
  CreditCard,
  FlaskConical,
  Hammer,
  Layers,
  PackageOpen,
  ScanLine,
  ShoppingCart,
  Warehouse,
} from 'lucide-react'
import { BayContext, type Tab, type WorkshopProps } from './context'
import { History } from './history'
import { copy, dictionary, type Term } from './i18n'
import { getProfile, useProfile, updateProfile, useStorageStatus, type Profile } from './profile'
import { missingCost, needsRepair } from './economy'
import { validate } from './graph'
import { Garage } from './Garage'
import { Library } from './Library'
import { Editor } from './Editor'
import { Cases, Shop } from './Shop'
import type { RobotBlueprint } from '../shared'
import './workshop.css'

export type { WorkshopProps }
const tabs = {
  garage: Warehouse,
  editor: Hammer,
  library: Layers,
  shop: ShoppingCart,
  inventory: Box,
  cases: PackageOpen,
}

export function Workshop(props: WorkshopProps) {
  const { lang, initial = 'garage', onExit, onFight, onTest } = props
  const profile = useProfile(),
    state = useStorageStatus()
  const [history, setHistory] = useState(() => new History(profile.current))
  const [bp, setBp] = useState(profile.current)
  const [tab, setTab] = useState<Tab>(initial)
  const [toast, setToast] = useState<Term>()
  const [busy, setBusy] = useState(false)
  const [vision, setVision] = useState(false),
    [xray, setXray] = useState(false)
  const timer = useRef<number>(0)
  const notify = useRef(props.onVision)
  notify.current = props.onVision
  const t = dictionary(lang)
  function notice(term: Term) {
    clearTimeout(timer.current)
    setToast(term)
    timer.current = window.setTimeout(() => setToast(undefined), 2800)
  }
  function go(target: Tab) {
    setTab(target)
    setVision(false)
    setXray(false)
    setToast(undefined)
  }
  useEffect(() => {
    notify.current?.(vision, xray)
  }, [vision, xray])
  useEffect(
    () => () => {
      clearTimeout(timer.current)
      notify.current?.(false, false)
    },
    [],
  )
  async function run(action: (p: Profile) => void, term?: Term) {
    try {
      await updateProfile(action)
      if (term) notice(term)
      return true
    } catch (e) {
      notice(e instanceof Error && Object.hasOwn(copy, e.message) ? (e.message as Term) : 'storage')
      return false
    }
  }
  function publish(next: RobotBlueprint) {
    setBp(next)
    void run((draft) => {
      draft.current = next
    })
  }
  function edit(next: RobotBlueprint) {
    publish(history.push(next))
  }
  function reset(next: RobotBlueprint) {
    setHistory(new History(next))
    setBp(next)
  }

  // Wait for queued IndexedDB edits before switching to a battle or parent menu.
  async function leave(destination: 'fight' | 'test' | 'menu') {
    if (busy) return
    setBusy(true)
    try {
      const success = await run((draft) => {
        draft.current = bp
      })
      if (!success && destination !== 'menu') return
      if (destination === 'menu') return onExit()
      const error = validate(bp, destination === 'test' || profile.demo)[0]
      if (error) {
        notice(error)
        return
      }
      if (destination === 'test') return onTest(bp)
      const live = getProfile()
      if (missingCost(live, bp) > 0) {
        go('garage')
        notice('buyMissing')
        return
      }
      if (needsRepair(live, bp)) {
        go('garage')
        notice('damaged')
        return
      }
      onFight(bp)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (e.target instanceof HTMLInputElement) {
        e.target.blur()
        return
      }
      e.stopImmediatePropagation()
      if (tab !== 'garage' && tab !== initial) go(initial)
      else void leave('menu')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const build = tab === 'garage' || tab === 'editor'
  return (
    <BayContext.Provider value={{ ...props, t, profile, bp, tab, go, run, edit, notice }}>
      <div className={'ovw ovw-' + tab}>
        <header className="ovw-head">
          <button aria-label={t('exit')} title={t('exit')} onClick={() => leave('menu')}>
            <ArrowLeft size={21} />
          </button>
          <img className="ovw-word" alt="OVERLOAD" src="./art/wordmark.svg" />
          <nav>
            {(Object.keys(tabs) as Tab[]).map((key) => {
              const Icon = tabs[key]
              return (
                <button key={key} aria-pressed={key === tab} onClick={() => go(key)}>
                  <Icon size={17} />
                  {t(key)}
                  {key === 'cases' && profile.freeCases > 0 && !profile.demo && (
                    <small>{profile.freeCases}</small>
                  )}
                </button>
              )
            })}
          </nav>
          <div className="ovw-credit">
            <CreditCard size={18} />
            {profile.demo ? t('demo') : profile.credits.toLocaleString('ru') + ' CR'}
          </div>
        </header>
        {state !== 'ok' && (
          <aside className="ovw-warning">{t(state === 'writeFailed' ? 'storage' : state)}</aside>
        )}
        {tab === 'editor' && <Editor history={history} publish={publish} vision={vision} xray={xray} />}
        {tab === 'garage' && <Garage vision={vision} xray={xray} />}
        {tab === 'library' && <Library reset={reset} />}
        {(tab === 'shop' || tab === 'inventory') && <Shop inventory={tab === 'inventory'} />}
        {tab === 'cases' && <Cases />}
        {build && (
          <footer className="ovw-foot">
            <button aria-pressed={vision} onClick={() => setVision(!vision)}>
              <ScanLine size={17} />
              Physics Vision
            </button>
            <button aria-pressed={xray} onClick={() => setXray(!xray)}>
              X-Ray
            </button>
            <div className="ovw-spacer" />
            {tab === 'garage' && (
              <button onClick={() => go('editor')}>
                <Hammer size={17} />
                {t('editor')}
              </button>
            )}
            <button disabled={busy} onClick={() => leave('test')}>
              <FlaskConical size={17} />
              {t('test')}
            </button>
            <button className="ovw-action" disabled={busy} onClick={() => leave('fight')}>
              {t('fight')}
              <ChevronRight size={20} />
            </button>
          </footer>
        )}
        {toast && (
          <div className="ovw-toast" role="status">
            {t(toast)}
          </div>
        )}
      </div>
    </BayContext.Provider>
  )
}
