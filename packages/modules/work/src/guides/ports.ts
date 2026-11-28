import type { Clock } from '@ops/kernel'
import type { Actor } from '@ops/platform'
import type { GUIDE_RECORD_TYPES, GUIDE_STATUSES } from './schema'

type GuideRecordType = (typeof GUIDE_RECORD_TYPES)[number]
export type GuideStatus = (typeof GUIDE_STATUSES)[number]

export interface GuideAppliesTo {
  readonly recordType: GuideRecordType | null
  readonly projectId: string | null
  readonly groupId: string | null
  readonly keywords: readonly string[]
}

export interface GuideVersion {
  readonly version: number
  readonly title: string
  readonly body: string
  readonly editedById: string | null
  readonly editedAt: number
}

export interface GuideSummary {
  readonly id: string
  readonly title: string
  readonly status: GuideStatus
  readonly version: number
  readonly updatedAt: number
  readonly appliesTo: GuideAppliesTo
}

export interface GuideRecord extends GuideSummary {
  readonly body: string
  readonly history: readonly GuideVersion[]
  readonly updatedById: string | null
}

// Every persisted column except id and timestamps.
export type GuideWrite = Omit<GuideRecord, 'id' | 'updatedAt'>

export type GuideMatchCandidate = Pick<GuideRecord, 'id' | 'title' | 'version' | 'body' | 'appliesTo' | 'updatedAt'>

export interface GuideTaskFacts {
  readonly title: string
  readonly description: string
  readonly projectId: string | null
  readonly groupId: string | null
}

export interface GuideListQuery {
  readonly q?: string
  readonly recordType?: GuideRecordType
  readonly status?: GuideStatus
  readonly limit: number
}

export interface GuideRepository {
  list(query: GuideListQuery): Promise<readonly GuideSummary[]>
  get(id: string): Promise<GuideRecord | undefined>
  create(data: GuideWrite): Promise<GuideRecord>
  // Compare-and-set on updatedAt; undefined when the guide changed meanwhile.
  update(id: string, expectedUpdatedAt: number, data: GuideWrite): Promise<GuideRecord | undefined>
  // Read with the actor's task access; undefined when hidden or missing.
  taskFacts(taskId: string): Promise<GuideTaskFacts | undefined>
  // Active guides whose project, group and record type do not exclude the task.
  matchCandidates(task: GuideTaskFacts): Promise<readonly GuideMatchCandidate[]>
}

export interface GuideAuditEvent {
  readonly verb: 'guide.created' | 'guide.updated' | 'guide.reverted' | 'guide.archived' | 'guide.restored'
  readonly guideId: string
  readonly title: string
  readonly version: number
}

export interface GuideDeps {
  readonly actor: Actor
  readonly clock: Clock
  readonly repo: GuideRepository
  readonly audit: (event: GuideAuditEvent) => Promise<void>
}
