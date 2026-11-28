import { asId, ok } from '@ops/kernel'
import { z } from 'zod'
import { accessDenied, createActivity, executeCommand, failure, parse, type CrmResult } from '../domain/helpers'
import type { CrmRecordType } from '../ports/records'
import type { CrmDeps } from '../ports/repository'

const archiveSchema = z
  .object({
    type: z.enum(['organization', 'contact', 'lead', 'deal']),
    id: z.string().trim().min(1),
    /** Omitted when the caller archives whatever version is current. */
    expectedUpdatedAt: z.number().int().min(0).optional(),
  })
  .strict()

interface Archived {
  type: CrmRecordType
  id: string
  /** The record's version after the change. */
  updatedAt: number
}

async function archiveWork(deps: CrmDeps, input: unknown): Promise<CrmResult<Archived>> {
  const parsed = parse(archiveSchema, input)
  if (!parsed.ok) return parsed
  const { type, id, expectedUpdatedAt } = parsed.value
  const current = await deps.repo.get(type, asId(id))
  if (current === undefined) return failure('NOT_FOUND', `${type} not found`)
  const denied = accessDenied<Archived>({ type, deps, record: {}, action: 'delete' })
  if (denied !== undefined) return denied
  return deps.uow.run(async () => {
    const version = await deps.repo.archive(type, asId(id), expectedUpdatedAt ?? current.updatedAt)
    if (version === undefined) return failure('CONFLICT', `${type} was updated by someone else`)
    await createActivity({ deps, record: { type, id: asId(id) }, verb: 'record.archived' })
    return ok({ type, id, updatedAt: version })
  })
}

/** Archives a record: it leaves every list and search, and only owners and managers may do it. */
export function archiveRecord(deps: CrmDeps, input: unknown): Promise<CrmResult<Archived>> {
  return executeCommand(deps, input, archiveWork)
}

async function archivedVersion(deps: CrmDeps, type: CrmRecordType, id: string): Promise<number | undefined> {
  return (await deps.repo.listArchived(type)).find((entry) => entry.id === id)?.updatedAt
}

const restoreSchema = z
  .object({
    type: z.enum(['organization', 'contact', 'lead', 'deal']),
    id: z.string().trim().min(1),
    /** Omitted when the caller restores whatever version is archived. */
    expectedUpdatedAt: z.number().int().min(0).optional(),
  })
  .strict()

async function restoreWork(deps: CrmDeps, input: unknown): Promise<CrmResult<Archived>> {
  const parsed = parse(restoreSchema, input)
  if (!parsed.ok) return parsed
  const { type, id, expectedUpdatedAt } = parsed.value
  const denied = accessDenied<Archived>({ type, deps, record: {}, action: 'delete' })
  if (denied !== undefined) return denied
  const expected = expectedUpdatedAt ?? (await archivedVersion(deps, type, id))
  if (expected === undefined) return failure('NOT_FOUND', `archived ${type} not found`)
  const version = await deps.repo.restore(type, asId(id), expected)
  if (version === undefined) return failure('CONFLICT', `${type} is not archived, or was changed meanwhile`)
  await createActivity({ deps, record: { type, id: asId(id) }, verb: 'record.restored' })
  return ok({ type, id, updatedAt: version })
}

/** Brings an archived record back into every list and search; only owners and managers may do it. */
export function restoreRecord(deps: CrmDeps, input: unknown): Promise<CrmResult<Archived>> {
  return executeCommand(deps, input, restoreWork)
}
