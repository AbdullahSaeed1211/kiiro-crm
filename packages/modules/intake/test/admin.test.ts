import { expect, it } from 'vitest'
import {
  createIntakeForm,
  getIntakeForm,
  listIntakeForms,
  patchIntakeForm,
  rotateIntakeServerKey,
  saveIntakeFormFields,
  sha256Hex,
  updateIntakeForm,
} from '../src'
import { memoryIntakeAdmin } from './memory-intake-admin'

async function formWithKeys(count: number) {
  const store = memoryIntakeAdmin()
  const created = await createIntakeForm(store.deps, { name: 'Website', key: 'website' })
  if (!created.ok) throw new Error('create failed')
  const keys: string[] = []
  for (let index = 0; index < count; index += 1) {
    const rotated = await rotateIntakeServerKey(store.deps, { id: created.value.id })
    if (rotated.ok) keys.push(rotated.value.serverKey)
  }
  return { store, id: created.value.id, keys }
}

it('never returns a stored key or its hash from a read', async () => {
  const { store, id, keys } = await formWithKeys(1)
  const hash = await sha256Hex(keys[0] ?? '')
  const everything = JSON.stringify([await listIntakeForms(store.deps), await getIntakeForm(store.deps, { id })])
  expect(everything).not.toContain(hash)
  expect(everything).not.toContain(keys[0] ?? 'missing')
  expect(everything).toContain('"serverKeyCount":1')
})

it('keeps the old key valid when a new one is added', async () => {
  const { store, id, keys } = await formWithKeys(2)
  const hashes = store.hashesOf(id)
  expect(keys).toHaveLength(2)
  expect(hashes).toEqual([await sha256Hex(keys[0] ?? ''), await sha256Hex(keys[1] ?? '')])
})

it('rejects every write from a staff member', async () => {
  const { store, id } = await formWithKeys(0)
  const staff = { ...store.deps, actor: { role: 'staff' } }
  const results = await Promise.all([
    createIntakeForm(staff, { name: 'Other', key: 'other' }),
    patchIntakeForm(staff, { id, active: false }),
    updateIntakeForm(staff, { id }),
    saveIntakeFormFields(staff, { id, fields: [] }),
    rotateIntakeServerKey(staff, { id }),
    listIntakeForms(staff),
  ])
  expect(results.map((result) => !result.ok && result.error.code)).toEqual(Array(6).fill('FORBIDDEN'))
})

it('checks the whole form when one setting changes', async () => {
  const { store, id } = await formWithKeys(0)
  const bad = await patchIntakeForm(store.deps, { id, allowedOrigins: ['https://www.example.test/form'] })
  expect(bad.ok).toBe(false)
  const good = await patchIntakeForm(store.deps, { id, active: false, allowedOrigins: ['https://www.example.test/'] })
  expect(good.ok && good.value).toMatchObject({
    active: false,
    allowedOrigins: ['https://www.example.test'],
    key: 'website',
  })
})
