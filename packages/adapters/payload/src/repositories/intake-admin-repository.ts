import { domainError, err, ok, type DomainError, type ErrorCode, type Result } from '@ops/kernel'
import type { IntakeFormAdminRepository } from '@ops/module-intake'
import type { PayloadRequest, Where } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { fieldOf, type Doc } from './documents'
import { storedStringList, toIntakeFormData, toIntakeFormRecord } from './intake-admin-codec'

const FAILURES: Readonly<Record<string, ErrorCode>> = {
  ValidationError: 'VALIDATION',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
}

const newFormData = (key: string, name: string) => ({
  key,
  name,
  active: true,
  targetRecordType: 'lead' as const,
  fieldMap: { name: 'title', email: 'email', phone: 'phone', company: 'companyName', message: 'notes' },
  allowedOrigins: [],
  requireTurnstile: true,
  serverKeyHashes: [],
  successMessage: 'Thanks. We will be in touch.',
})

/** Payload's user-facing rejections, such as a duplicate key; anything else is unexpected and is rethrown. */
function knownFailure(error: unknown): DomainError | undefined {
  const code = error instanceof Error ? FAILURES[error.name] : undefined
  return code === undefined || !(error instanceof Error) ? undefined : domainError(code, error.message)
}

async function write<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await run())
  } catch (error) {
    const failure = knownFailure(error)
    if (failure === undefined) throw error
    return err(failure)
  }
}

/** Intake form administration through the Payload local API, carrying the signed-in request. */
export function createIntakeAdminRepository(req: PayloadRequest): IntakeFormAdminRepository {
  const { payload } = req
  const collection = COLLECTIONS.intakeForms
  const findWhere = async (where: Where): Promise<Doc | undefined> =>
    (await payload.find({ collection, where, limit: 1, depth: 0, req })).docs.at(0)
  const findOne = (id: string) => findWhere({ id: { equals: id } })
  const update = (id: string, data: Record<string, unknown>) =>
    write(async () => {
      await payload.update({ collection, id, data, req })
      return undefined
    })
  return {
    list: async () =>
      (await payload.find({ collection, sort: 'name', pagination: false, depth: 0, req })).docs.map(toIntakeFormRecord),
    get: async (id) => {
      const doc = await findOne(id)
      return doc === undefined ? undefined : toIntakeFormRecord(doc)
    },
    findByKey: async (key) => {
      const doc = await findWhere({ key: { equals: key } })
      return doc === undefined ? undefined : toIntakeFormRecord(doc)
    },
    create: ({ key, name }) =>
      write(async () =>
        toIntakeFormRecord(await payload.create({ collection, data: newFormData(key, name), depth: 0, req })),
      ),
    update: (id, settings) => update(id, toIntakeFormData(settings)),
    saveFields: (id, { formFields, fieldMap }) => update(id, { formFields, fieldMap }),
    saveFieldMap: (id, fieldMap) => update(id, { fieldMap }),
    addServerKeyHash: async (id, hash) => {
      const doc = await findOne(id)
      if (doc === undefined) return err(domainError('NOT_FOUND', 'Intake form not found.'))
      return update(id, { serverKeyHashes: [...storedStringList(fieldOf(doc, 'serverKeyHashes')), hash] })
    },
  }
}
