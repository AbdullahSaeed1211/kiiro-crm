import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

/** Adds a deliverable description, a comment thread table for deliverables and content items, and the scope of a portal link. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE deliverables ADD COLUMN description text`)
  await db.run(sql`ALTER TABLE portal_links ADD COLUMN scope text DEFAULT 'full' NOT NULL`)
  await db.run(sql`CREATE TABLE approval_comments (
    id text(36) PRIMARY KEY NOT NULL,
    project_id text(36) NOT NULL REFERENCES projects(id) ON UPDATE no action ON DELETE set null,
    subject_type text NOT NULL,
    subject_id text NOT NULL,
    side text NOT NULL,
    author_user_id text(36) REFERENCES users(id) ON UPDATE no action ON DELETE set null,
    author_contact_id text(36) REFERENCES contacts(id) ON UPDATE no action ON DELETE set null,
    author_name text NOT NULL,
    body text NOT NULL,
    occurred_at numeric NOT NULL,
    updated_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    created_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  )`)
  await db.run(sql`CREATE INDEX approval_comments_project_idx ON approval_comments(project_id)`)
  await db.run(sql`CREATE INDEX approval_comments_subject_id_idx ON approval_comments(subject_id)`)
  await db.run(sql`CREATE INDEX approval_comments_author_user_idx ON approval_comments(author_user_id)`)
  await db.run(sql`CREATE INDEX approval_comments_author_contact_idx ON approval_comments(author_contact_id)`)
  await db.run(sql`CREATE INDEX approval_comments_updated_at_idx ON approval_comments(updated_at)`)
  await db.run(sql`CREATE INDEX approval_comments_created_at_idx ON approval_comments(created_at)`)
  await db.run(
    sql`CREATE INDEX subjectType_subjectId_occurredAt_idx ON approval_comments(subject_type, subject_id, occurred_at)`,
  )
  await db.run(
    sql`ALTER TABLE payload_locked_documents_rels ADD approval_comments_id text(36) REFERENCES approval_comments(id) ON DELETE cascade`,
  )
  await db.run(
    sql`CREATE INDEX payload_locked_documents_rels_approval_comments_id_idx ON payload_locked_documents_rels(approval_comments_id)`,
  )
}

/** Drops the comment table, so comments are lost, and the link scope, so approvals links would open the full portal; revoke them first. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX payload_locked_documents_rels_approval_comments_id_idx`)
  await db.run(sql`ALTER TABLE payload_locked_documents_rels DROP COLUMN approval_comments_id`)
  await db.run(sql`DROP TABLE approval_comments`)
  await db.run(sql`ALTER TABLE portal_links DROP COLUMN scope`)
  await db.run(sql`ALTER TABLE deliverables DROP COLUMN description`)
}
