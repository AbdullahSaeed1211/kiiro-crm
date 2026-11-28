import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

// Queue claims with a lease, and a numeric priority so the queue sorts urgent first in SQL.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE tasks ADD COLUMN claimed_at numeric`)
  await db.run(sql`ALTER TABLE tasks ADD COLUMN lease_expires_at numeric`)
  await db.run(sql`ALTER TABLE tasks ADD COLUMN priority_weight numeric`)
  await db.run(sql`UPDATE tasks SET priority_weight = CASE priority
      WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END`)
  await db.run(sql`CREATE INDEX tasks_lease_expires_at_idx ON tasks(lease_expires_at)`)
  await db.run(sql`CREATE INDEX tasks_priority_weight_idx ON tasks(priority_weight)`)
  // Activity verbs are plain text in D1, so the new task.* verbs need no constraint change.
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX tasks_priority_weight_idx`)
  await db.run(sql`DROP INDEX tasks_lease_expires_at_idx`)
  await db.run(sql`ALTER TABLE tasks DROP COLUMN priority_weight`)
  await db.run(sql`ALTER TABLE tasks DROP COLUMN lease_expires_at`)
  await db.run(sql`ALTER TABLE tasks DROP COLUMN claimed_at`)
}
