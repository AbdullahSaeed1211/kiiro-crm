import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

/** A nullable unique request key makes a retried task create return the first task instead of a copy. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE tasks ADD COLUMN request_key text`)
  await db.run(sql`CREATE UNIQUE INDEX tasks_request_key_idx ON tasks(request_key)`)
}

/** Removes only the request key; task records remain intact. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX tasks_request_key_idx`)
  await db.run(sql`ALTER TABLE tasks DROP COLUMN request_key`)
}
