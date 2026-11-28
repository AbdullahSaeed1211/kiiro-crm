import { domainError, err, ok, type Result } from '@ops/kernel'
import type { IntakeAdminDeps, IntakeFormAdminRepository, IntakeFormRecord, IntakeFormSettings } from '../src'

interface Stored extends IntakeFormRecord {
  readonly serverKeyHashes: readonly string[]
}

const blank = (id: string, key: string, name: string): Stored => ({
  id,
  key,
  name,
  active: true,
  requireTurnstile: true,
  allowedOrigins: [],
  defaultAssigneeIds: [],
  notifyUserIds: [],
  notifyGroupIds: [],
  successMessage: 'Thanks. We will be in touch.',
  redirectUrl: '',
  emailAlias: '',
  serverKeyCount: 0,
  formFields: [],
  fieldMap: { name: 'title' },
  updatedAt: 0,
  serverKeyHashes: [],
})

const settingsChange = (settings: IntakeFormSettings): Partial<Stored> => ({
  name: settings.name,
  key: settings.key,
  active: settings.active,
  allowedOrigins: settings.allowedOrigins,
  requireTurnstile: settings.requireTurnstile,
  successMessage: settings.successMessage,
  defaultAssigneeIds: settings.defaultAssigneeIds,
  notifyUserIds: settings.notifyUserIds,
  notifyGroupIds: settings.notifyGroupIds,
  redirectUrl: settings.redirectUrl ?? '',
  emailAlias: settings.emailAlias ?? '',
})

const publicOf = ({ serverKeyHashes, ...record }: Stored): IntakeFormRecord => ({
  ...record,
  serverKeyCount: serverKeyHashes.length,
})

function repoOver(forms: Map<string, Stored>): IntakeFormAdminRepository {
  const save = (id: string, change: Partial<Stored>): Result<undefined> => {
    const current = forms.get(id)
    if (current === undefined) return err(domainError('NOT_FOUND', 'Not Found'))
    forms.set(id, { ...current, ...change })
    return ok(undefined)
  }
  return {
    list: () => Promise.resolve([...forms.values()].map(publicOf)),
    get: (id) => {
      const stored = forms.get(id)
      return Promise.resolve(stored === undefined ? undefined : publicOf(stored))
    },
    findByKey: (key) => {
      const found = [...forms.values()].find((form) => form.key === key)
      return Promise.resolve(found === undefined ? undefined : publicOf(found))
    },
    create: ({ key, name }) => {
      if ([...forms.values()].some((form) => form.key === key))
        return Promise.resolve(err(domainError('VALIDATION', 'The following field is invalid: key')))
      const stored = blank(`form-${String(forms.size + 1)}`, key, name)
      forms.set(stored.id, stored)
      return Promise.resolve(ok(publicOf(stored)))
    },
    update: (id, settings) => Promise.resolve(save(id, settingsChange(settings))),
    saveFields: (id, change) => Promise.resolve(save(id, change)),
    saveFieldMap: (id, fieldMap) => Promise.resolve(save(id, { fieldMap })),
    addServerKeyHash: (id, hash) => {
      const current = forms.get(id)
      if (current === undefined) return Promise.resolve(err(domainError('NOT_FOUND', 'Intake form not found.')))
      return Promise.resolve(save(id, { serverKeyHashes: [...current.serverKeyHashes, hash] }))
    },
  }
}

/** In-memory intake form store for tests; the stored hashes stay readable here and nowhere else. */
export function memoryIntakeAdmin(role = 'owner') {
  const forms = new Map<string, Stored>()
  const issued: string[] = []
  const deps: IntakeAdminDeps = {
    actor: { role },
    repo: repoOver(forms),
    newServerKey: () => {
      issued.push(`intake_key-${String(issued.length + 1)}`)
      return issued.at(-1) ?? ''
    },
    allowedTargets: new Set(['title', 'email', 'phone', 'ignore']),
  }
  return { deps, hashesOf: (id: string) => forms.get(id)?.serverKeyHashes ?? [] }
}
