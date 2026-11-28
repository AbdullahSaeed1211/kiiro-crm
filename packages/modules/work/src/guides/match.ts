import type { GuideMatchCandidate, GuideTaskFacts } from './ports'
import { GUIDE_MATCH_BODY_MAX } from './schema'

export interface MatchedGuide {
  readonly id: string
  readonly title: string
  readonly version: number
  readonly body: string
}

// An unset criterion matches anything; a set one must equal the task's value.
const fits = (wanted: string | null, actual: string | null) => wanted === null || wanted === actual
const weight = (set: string | null, points: number) => (set === null ? 0 : points)

// Null when a set criterion misses; otherwise higher is more specific.
function score(task: GuideTaskFacts, text: string, guide: GuideMatchCandidate): number | null {
  const { appliesTo } = guide
  const scoped = fits(appliesTo.projectId, task.projectId) && fits(appliesTo.groupId, task.groupId)
  if (!scoped || !fits(appliesTo.recordType, 'task')) return null
  const hits = appliesTo.keywords.filter((keyword) => text.includes(keyword)).length
  if (appliesTo.keywords.length > 0 && hits === 0) return null
  return weight(appliesTo.projectId, 100) + weight(appliesTo.groupId, 50) + hits * 4 + weight(appliesTo.recordType, 1)
}

/** Ranks by project, group, keyword hits, then recordType; ties go to the most recently updated guide. */
export function rankGuides(
  task: GuideTaskFacts,
  candidates: readonly GuideMatchCandidate[],
  limit = 3,
): readonly MatchedGuide[] {
  const text = `${task.title}\n${task.description}`.toLowerCase()
  return candidates
    .flatMap((guide) => {
      const value = score(task, text, guide)
      return value === null ? [] : [{ guide, value }]
    })
    .sort((a, b) => b.value - a.value || b.guide.updatedAt - a.guide.updatedAt)
    .slice(0, limit)
    .map(({ guide }) => ({
      id: guide.id,
      title: guide.title,
      version: guide.version,
      body: guide.body.slice(0, GUIDE_MATCH_BODY_MAX),
    }))
}
