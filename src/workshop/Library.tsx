import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Download, FileInput, FolderOpen, Save, Trash2, Upload } from 'lucide-react'
import { presets } from '../content'
import type { RobotBlueprint } from '../shared'
import { useBay } from './context'
import { check } from './check'
import { missingCost } from './economy'
import { download, readFile } from './files'
import { analyze, parseBlueprint } from './graph'
import { uid } from './ledger'
import { parseProfile } from './profile'
import { Stats } from './Stats'

export function Library({ reset }: { reset: (bp: RobotBlueprint) => void }) {
  const { t, lang, bp, stage, profile, go, edit, run, notice } = useBay()
  const [picked, setPicked] = useState(bp)
  const [name, setName] = useState(bp.name)
  const [confirm, setConfirm] = useState(false)
  const file = useRef<HTMLInputElement>(null),
    userFile = useRef<HTMLInputElement>(null)
  const cost = missingCost(profile, picked)
  const custom = profile.saved.some((b) => b.id === picked.id)
  useEffect(() => {
    stage.garage(picked, { autoRotate: false, centerX: 0.5, reset: true })
  }, [stage, picked])
  function pick(item: RobotBlueprint) {
    setPicked(item)
    setName(item.name)
    setConfirm(false)
  }
  function choose() {
    edit({ ...picked, name: name.trim() || picked.name })
    go('garage')
  }
  async function save(copy = false) {
    const next = { ...picked, name: name.trim() || picked.name, id: copy || !custom ? uid() : picked.id }
    if (
      await run((p) => {
        const existing = p.saved.findIndex((x) => x.id === next.id)
        if (existing < 0) {
          check(p.saved.length < 32, 'maxSaved')
          p.saved.unshift(next)
        } else p.saved[existing] = next
      }, 'saved')
    )
      pick(next)
  }
  async function remove() {
    if (!confirm) {
      setConfirm(true)
      return
    }
    if (
      await run((p) => {
        p.saved = p.saved.filter((item) => item.id !== picked.id)
      }, 'done')
    )
      pick(bp)
  }
  async function load(file: File, full = false) {
    try {
      if (full) {
        const incoming = parseProfile(await readFile(file, 12 * 1024 * 1024))
        if (!window.confirm(t('confirmImport'))) return
        if (await run((p) => Object.assign(p, incoming), 'done')) {
          reset(incoming.current)
          pick(incoming.current)
        }
      } else pick({ ...parseBlueprint(await readFile(file)), id: uid() })
    } catch {
      notice('invalid')
    }
  }
  function row(item: RobotBlueprint) {
    const price = missingCost(profile, item)
    return (
      <button
        key={item.id}
        aria-pressed={
          picked === item ||
          (picked !== bp && custom && picked.id === item.id && profile.saved.includes(item))
        }
        onClick={() => pick(item)}
        onDoubleClick={() => {
          edit(item)
          go('garage')
        }}
      >
        <i style={{ background: item.color }} />
        <span>
          {item.name}
          <small>
            {item.parts.length} · {analyze(item).mass} {t('kg')}
          </small>
        </span>
        <small className={price ? 'ovw-needed' : ''}>
          {price ? '+' + price + ' CR' : <Check aria-label={t('owned')} size={16} />}
        </small>
      </button>
    )
  }
  return (
    <>
      <aside className="ovw-left ovw-panel ovw-blueprints">
        <h3>{t('library')}</h3>
        <button className="ovw-wide ovw-current" aria-pressed={picked === bp} onClick={() => pick(bp)}>
          <FolderOpen size={17} />
          <span>
            {t('current')}
            <strong>{bp.name}</strong>
          </span>
        </button>
        <div className="ovw-list">
          {profile.saved.length > 0 && (
            <>
              <h5>
                {t('custom')}
                <em>{profile.saved.length} / 32</em>
              </h5>
              {profile.saved.map(row)}
            </>
          )}
          <h5>{t('factory')}</h5>
          {presets.map(row)}
        </div>
        <div className="ovw-row">
          <button onClick={() => file.current?.click()}>
            <FileInput size={15} />
            {t('import')}
          </button>
          <button onClick={() => download('OVERLOAD-' + picked.name, picked)}>
            <Download size={15} />
            {t('export')}
          </button>
        </div>
      </aside>
      <aside className="ovw-right ovw-panel">
        <label htmlFor="ovw-name">{t('name')}</label>
        <input id="ovw-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
        <div className="ovw-row">
          <button onClick={() => save()}>
            <Save size={16} />
            {t('save')}
          </button>
          {custom && (
            <button onClick={() => save(true)} title={t('duplicate')}>
              <Copy size={16} />
            </button>
          )}
          {custom && (
            <button onClick={remove} title={t('remove')}>
              <Trash2 size={16} />
              {confirm ? t('remove') + '?' : ''}
            </button>
          )}
        </div>
        {cost > 0 && (
          <p className="ovw-alert">
            {lang === 'ru' ? 'Докупить в гараже' : 'Buy in garage'} · {cost} CR
          </p>
        )}
        <button className="ovw-wide ovw-action" onClick={choose}>
          <Check size={17} />
          {t('select')}
        </button>
        <Stats robot={picked} />
        <h5>{t('profile')}</h5>
        <div className="ovw-row">
          <button onClick={() => userFile.current?.click()}>
            <Upload size={15} />
            {t('import')}
          </button>
          <button onClick={() => download('OVERLOAD-profile', profile)}>
            <Download size={15} />
            {t('export')}
          </button>
        </div>
      </aside>
      <input
        hidden
        ref={file}
        type="file"
        accept=".json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void load(f)
        }}
      />
      <input
        hidden
        ref={userFile}
        type="file"
        accept=".json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void load(f, true)
        }}
      />
    </>
  )
}
