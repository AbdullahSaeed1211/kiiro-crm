import type { ProductContext } from '../../auth/context'

const CATEGORIES = new Set(['backlog', 'open', 'active', 'waiting', 'done_success', 'done_failure', 'cancelled'])
const COLORS = new Set(['gray', 'blue', 'green', 'amber', 'red', 'violet', 'teal', 'pink'])
const CLOSED = new Set(['done_success', 'done_failure', 'cancelled'])

const stringValue = (value: unknown, fallback = ''): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback

function stageOf(row: unknown, position: number) {
  const stage = row as Record<string, unknown>
  const category = stringValue(stage.category)
  if (!CATEGORIES.has(category)) return []
  return [
    {
      id: stringValue(stage.id, `stage-${String(position)}`),
      name: stringValue(stage.name),
      category,
      color: COLORS.has(stringValue(stage.color)) ? stringValue(stage.color) : 'gray',
      position,
      ...(typeof stage.probability === 'number' ? { probability: stage.probability } : {}),
      ...(Array.isArray(stage.requiredFields)
        ? { requiredFields: stage.requiredFields.filter((key): key is string => typeof key === 'string') }
        : {}),
    },
  ]
}

/** The workflows as the settings page and the product API show them: each stage with category, order and required fields. */
export async function loadWorkflowCatalog(context: ProductContext, overrideAccess = true) {
  const result = await context.payload.find({
    collection: 'workflows',
    sort: 'recordType',
    pagination: false,
    depth: 0,
    overrideAccess,
    req: context.req,
  })
  return result.docs.map((doc) => {
    const stages = Array.isArray(doc.stages) ? doc.stages.flatMap(stageOf) : []
    return {
      id: doc.id,
      recordType: stringValue(doc.recordType),
      name: stringValue(doc.name),
      stages,
      defaultStageId: stringValue(doc.defaultStageId, stages.find((stage) => !CLOSED.has(stage.category))?.id ?? ''),
    }
  })
}
