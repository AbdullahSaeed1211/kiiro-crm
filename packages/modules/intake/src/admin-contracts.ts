import type { Result } from '@ops/kernel'
import type { FormField } from './form-fields'
import type { IntakeFormSettings } from './settings'

/** An intake form as managers see it; stored server key hashes never appear here, only their count. */
export interface IntakeFormRecord {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly active: boolean
  readonly requireTurnstile: boolean
  readonly allowedOrigins: readonly string[]
  readonly defaultOwnerId?: string
  readonly defaultAssigneeIds: readonly string[]
  readonly defaultSourceId?: string
  readonly notifyUserIds: readonly string[]
  readonly notifyGroupIds: readonly string[]
  readonly successMessage: string
  readonly redirectUrl: string
  readonly emailAlias: string
  readonly serverKeyCount: number
  readonly formFields: readonly FormField[]
  readonly fieldMap: Readonly<Record<string, string>>
  readonly updatedAt: number
}

/** Persistence for intake form administration; failures the store rejects come back as results. */
export interface IntakeFormAdminRepository {
  list(): Promise<readonly IntakeFormRecord[]>
  get(id: string): Promise<IntakeFormRecord | undefined>
  findByKey(key: string): Promise<IntakeFormRecord | undefined>
  create(draft: Readonly<{ key: string; name: string }>): Promise<Result<IntakeFormRecord>>
  update(id: string, settings: IntakeFormSettings): Promise<Result<undefined>>
  saveFields(
    id: string,
    change: Readonly<{ formFields: readonly FormField[]; fieldMap: Readonly<Record<string, string>> }>,
  ): Promise<Result<undefined>>
  saveFieldMap(id: string, fieldMap: Readonly<Record<string, string>>): Promise<Result<undefined>>
  /** Appends a hash to the form's stored server key hashes; earlier hashes keep working. */
  addServerKeyHash(id: string, hash: string): Promise<Result<undefined>>
}

/** Everything the intake administration use cases need. */
export interface IntakeAdminDeps {
  readonly actor: Readonly<{ role: string }>
  readonly repo: IntakeFormAdminRepository
  readonly newServerKey: () => string
  /** Lead fields an answer may fill; absent for the questions editor, which does not check targets. */
  readonly allowedTargets?: ReadonlySet<string>
}
