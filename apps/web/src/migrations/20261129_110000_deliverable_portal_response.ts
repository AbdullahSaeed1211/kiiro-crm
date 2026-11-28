import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

/** Records which client contact answered a deliverable or content item through their portal link, and when a content item was sent for approval. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`ALTER TABLE deliverables ADD COLUMN responded_by_contact_id text(36) REFERENCES contacts(id) ON UPDATE no action ON DELETE set null`,
  )
  await db.run(sql`CREATE INDEX deliverables_responded_by_contact_idx ON deliverables(responded_by_contact_id)`)
  await db.run(sql`ALTER TABLE content_items ADD COLUMN approval_sent_at numeric`)
  await db.run(sql`ALTER TABLE content_items ADD COLUMN responded_at numeric`)
  await db.run(
    sql`ALTER TABLE content_items ADD COLUMN responded_by_contact_id text(36) REFERENCES contacts(id) ON UPDATE no action ON DELETE set null`,
  )
  await db.run(sql`ALTER TABLE content_items ADD COLUMN response_note text`)
  await db.run(sql`CREATE INDEX content_items_responded_by_contact_idx ON content_items(responded_by_contact_id)`)
}

/** Removes only the approval columns; deliverables and content items remain. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX content_items_responded_by_contact_idx`)
  await db.run(sql`ALTER TABLE content_items DROP COLUMN response_note`)
  await db.run(sql`ALTER TABLE content_items DROP COLUMN responded_by_contact_id`)
  await db.run(sql`ALTER TABLE content_items DROP COLUMN responded_at`)
  await db.run(sql`ALTER TABLE content_items DROP COLUMN approval_sent_at`)
  await db.run(sql`DROP INDEX deliverables_responded_by_contact_idx`)
  await db.run(sql`ALTER TABLE deliverables DROP COLUMN responded_by_contact_id`)
}
