import { useEffect, useId, useState } from 'react'
import type { AgentTeamModelSelection } from '@contexera/dsh-agent-team/types'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { TeamModelCatalog, TeamModelEffortOption, TeamSidebarProps } from './slots.ts'
import { Button, IconChevronDownOutlineRegular, Menu } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives'
import createCss from './create.module.css'
import css from './sidebar.module.css'

function modelKey(provider: string, model: string): string {
  return `${provider}\u0000${model}`
}

/** Shared Host catalog: one in-flight read while pending, last good value afterwards; a loader that starts throwing keeps serving that value. */
interface ModelCatalogCache {
  inflight?: Promise<RemoteResult<TeamModelCatalog>>
  value?: TeamModelCatalog
}

const modelCatalogCaches = new WeakMap<TeamSidebarProps['loadModels'], ModelCatalogCache>()

function sharedCatalog(loadModels: TeamSidebarProps['loadModels']): Promise<RemoteResult<TeamModelCatalog>> {
  const cached = modelCatalogCaches.get(loadModels)
  if (cached?.inflight !== undefined) return cached.inflight
  const next = loadModels()
  const entry = cached ?? {}
  entry.inflight = next
  modelCatalogCaches.set(loadModels, entry)
  const forget = (result: RemoteResult<TeamModelCatalog> | undefined): void => {
    if (modelCatalogCaches.get(loadModels) === entry && entry.inflight === next) {
      delete entry.inflight
      if (result !== undefined && result.ok) entry.value = result.value
    }
  }
  next.then(
    (result) => { forget(result) },
    () => { forget(undefined) },
  )
  return next
}

/** Best-effort warm so pickers open with rows; failures belong to the picker's own error surface. */
export function warmModelCatalog(loadModels: TeamSidebarProps['loadModels']): void {
  try {
    void sharedCatalog(loadModels).catch(() => {
      // The picker that later reads surfaces the failure with its retry entry.
    })
  } catch {
    // Same: a synchronously refused warm leaves no trace; the picker reports it.
  }
}

/**
 * Shared provider/model dropdown for the create and edit forms. Mounts open with the warmed value and revalidate behind it;
 * a refused or failed read with no warmed value renders a retryable error rather than stranding the field on "loading".
 */
export function ModelPickerField({ model, onModelChange, loadModels, disabled, label, t }: {
  readonly label?: string
  readonly model: AgentTeamModelSelection | undefined
  readonly onModelChange: (choice: AgentTeamModelSelection | undefined) => void
  readonly loadModels: TeamSidebarProps['loadModels']
  readonly disabled: boolean
  readonly t: TeamSidebarProps['t']
}) {
  const [catalog, setCatalog] = useState(() => modelCatalogCaches.get(loadModels)?.value)
  const [modelsError, setModelsError] = useState<string>()
  const [reloadToken, setReloadToken] = useState(0)
  useEffect(() => {
    let mounted = true
    let pending: Promise<RemoteResult<TeamModelCatalog>>
    try {
      pending = sharedCatalog(loadModels)
    } catch (error) {
      // A synchronously refused read (an undeclared remote, a dead scope) surfaces as the same retryable failure; last good rows stay rendered.
      setModelsError(error instanceof Error ? error.message : String(error))
      return
    }
    void pending.then(
      (result) => {
        if (!mounted) return
        if (result.ok) {
          setCatalog(result.value)
          setModelsError(undefined)
        } else {
          setModelsError(result.error.message)
        }
      },
      (error: unknown) => {
        // A rejected read (a transport that died mid-call) retries like any other failure.
        if (!mounted) return
        setModelsError(error instanceof Error ? error.message : String(error))
      },
    )
    return () => { mounted = false }
  }, [loadModels, reloadToken])

  const groups = catalog?.groups
  const failed = catalog?.failures.map(provider => provider.name || provider.id).join(', ')
  const warning = modelsError !== undefined ? t('modelsLoadFailed', { message: modelsError })
    : failed ? t('modelProvidersFailed', { providers: failed }) : undefined

  // No "follow the Host default" row: a Member always runs a named route, so the picker only lists real routes.
  const items: MenuEntry[] = []
  const byKey = new Map<string, { provider: string; id: string; name: string; efforts: readonly TeamModelEffortOption[] }>()
  for (const group of groups ?? []) {
    items.push({ type: 'label', id: `model-group:${group.id}`, text: group.name })
    for (const entry of group.models) {
      const key = modelKey(group.id, entry.id)
      byKey.set(key, { provider: group.id, id: entry.id, name: entry.name, efforts: entry.reasoning?.efforts ?? [] })
      items.push({ id: key, label: entry.name })
    }
  }
  const selectedModelKey = model === undefined ? '' : modelKey(model.provider, model.model)
  const triggerLabel = model === undefined
    ? t('modelChoose')
    : byKey.get(selectedModelKey)?.name ?? `${model.provider} / ${model.model}`
  // The effort field only makes sense for a chosen model with adapter-exposed efforts.
  const efforts = model === undefined ? [] : byKey.get(selectedModelKey)?.efforts ?? []
  const effortItems: MenuEntry[] = [{ id: '', label: t('effortFollowDefault') }, ...efforts.map(effort => ({ id: effort.id, label: effort.name }))]
  const selectedEffort = model?.reasoningEffort ?? ''
  const effortTriggerLabel = model === undefined || selectedEffort === ''
    ? t('effortFollowDefault')
    : efforts.find(effort => effort.id === selectedEffort)?.name ?? selectedEffort

  return <div className={createCss.modelFields}>
    <div className={createCss.field}>
      <span>{label ?? t('memberModel')}</span>
      {groups === undefined && modelsError === undefined && <small className={css.editHint}>{t('modelsLoading')}</small>}
      {warning !== undefined && (
        <p className={css.editHint}>
          <span role="alert">{warning}</span>
          {' '}
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => { setModelsError(undefined); setReloadToken(token => token + 1) }}
          >
            {t('retry')}
          </Button>
        </p>
      )}
      {groups !== undefined && (groups.length > 0 || !failed) && <ModelMenu
        label={label ?? t('memberModel')} value={triggerLabel} disabled={disabled}
        items={items} selectedId={selectedModelKey}
        onSelect={key => {
          const choice = byKey.get(key)
          if (choice !== undefined) onModelChange({ provider: choice.provider, model: choice.id })
        }}
      />}
    </div>
    {model !== undefined && efforts.length > 0 && <div className={createCss.field}>
      <span>{t('reasoningEffort')}</span>
      <ModelMenu
        label={t('reasoningEffort')} value={effortTriggerLabel} disabled={disabled}
        items={effortItems} selectedId={selectedEffort}
        onSelect={key => {
          const route = { provider: model.provider, model: model.model }
          onModelChange(key === '' ? route : { ...route, reasoningEffort: key as NonNullable<AgentTeamModelSelection['reasoningEffort']> })
        }}
      />
    </div>}
  </div>
}

function ModelMenu({ label, value, disabled, items, selectedId, onSelect }: {
  label: string
  value: string
  disabled: boolean
  items: MenuEntry[]
  selectedId: string
  onSelect: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const valueId = useId()
  return <Menu
    open={open}
    portal
    minWidthFromAnchor
    listClassName={createCss.menuCap!}
    items={items}
    selectedId={selectedId}
    onSelect={key => { setOpen(false); onSelect(key) }}
    onClose={() => { setOpen(false) }}
    anchor={
      <button
        type="button"
        className={createCss.selectTrigger}
        aria-label={label}
        aria-describedby={valueId}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => { setOpen(value => !value) }}
      >
        <span id={valueId} className={createCss.selectValue} title={value}>{value}</span>
        <span className={`${createCss.chevron!} ${open ? createCss.chevronOpen! : ''}`} aria-hidden><IconChevronDownOutlineRegular /></span>
      </button>
    }
  />
}

export function sameModel(left: AgentTeamModelSelection | null | undefined, right: AgentTeamModelSelection | null | undefined): boolean {
  // `null` and an absent field both mean "no override", so they are the same
  // state even though the update request distinguishes them.
  if (left === undefined || left === null) return right === undefined || right === null
  if (right === undefined || right === null) return false
  return left.provider === right.provider && left.model === right.model && left.reasoningEffort === right.reasoningEffort
}
