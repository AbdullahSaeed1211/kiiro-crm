import { createIntakeFormBodySchema, intakeFormPatchSchema, saveIntakeFormFieldsBodySchema } from '@ops/module-intake'
import type { ApiContract } from './contract-types'

// Intake form management for owners and managers (spec §12.3); a stored server key is never returned.
export const INTAKE_FORM_CONTRACTS = {
  'intakeForms.list': {
    method: 'GET',
    path: '/api/v1/intake-forms',
    summary:
      'Intake forms with key, name, accepting flag, allowed origins, default owner, source, notify list and question count; server keys are never returned.',
    success: 200,
  },
  'intakeForms.get': {
    method: 'GET',
    path: '/api/v1/intake-forms/:id',
    summary: 'One intake form with its settings, questions and field mapping.',
    success: 200,
  },
  'intakeForms.create': {
    method: 'POST',
    path: '/api/v1/intake-forms',
    summary: 'Create an active lead form with the default answer mapping from a name and a unique lowercase key.',
    body: createIntakeFormBodySchema,
    success: 201,
  },
  'intakeForms.update': {
    method: 'PATCH',
    path: '/api/v1/intake-forms/:id',
    summary:
      'Change the settings you send (including active, which sets whether the form accepts leads); the rest keep their stored values.',
    body: intakeFormPatchSchema,
    success: 200,
  },
  'intakeForms.saveFields': {
    method: 'PUT',
    path: '/api/v1/intake-forms/:id/fields',
    summary:
      'Replace the hosted form questions, each with the lead field its answer fills, and optionally replace the whole field mapping.',
    body: saveIntakeFormFieldsBodySchema,
    success: 200,
  },
  'intakeForms.rotateKey': {
    method: 'POST',
    path: '/api/v1/intake-forms/:id/rotate-key',
    summary:
      'Add a server key and return it once as { serverKey }; earlier keys keep working and no call returns a stored key.',
    success: 200,
  },
} as const satisfies Readonly<Record<string, ApiContract>>
