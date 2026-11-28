import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

/** Records who asked for an agent send and who decided it; mail nobody had to approve leaves them empty. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE email_messages ADD COLUMN requested_by_id text(36)`)
  await db.run(sql`ALTER TABLE email_messages ADD COLUMN decided_by_id text(36)`)
  await db.run(sql`ALTER TABLE email_messages ADD COLUMN decided_at numeric`)
  await db.run(sql`ALTER TABLE email_messages ADD COLUMN decision_reason text`)
}

/** Removes only the approval columns; messages stay, and a message still waiting keeps its status. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE email_messages DROP COLUMN decision_reason`)
  await db.run(sql`ALTER TABLE email_messages DROP COLUMN decided_at`)
  await db.run(sql`ALTER TABLE email_messages DROP COLUMN decided_by_id`)
  await db.run(sql`ALTER TABLE email_messages DROP COLUMN requested_by_id`)
}
