import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

// Markdown SOP guides with capped version history; archived by status.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE guides (
    id text(36) PRIMARY KEY NOT NULL,
    title text NOT NULL,
    body text,
    status text DEFAULT 'draft' NOT NULL,
    version numeric NOT NULL,
    record_type text,
    project_id text,
    group_id text,
    keywords text DEFAULT '[]',
    history text,
    updated_by_id text(36) REFERENCES users(id) ON UPDATE no action ON DELETE set null,
    updated_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    created_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  )`)
  await db.run(sql`CREATE INDEX guides_status_idx ON guides(status)`)
  await db.run(sql`CREATE INDEX guides_project_id_idx ON guides(project_id)`)
  await db.run(sql`CREATE INDEX guides_group_id_idx ON guides(group_id)`)
  await db.run(sql`CREATE INDEX guides_updated_by_idx ON guides(updated_by_id)`)
  await db.run(sql`CREATE INDEX guides_updated_at_idx ON guides(updated_at)`)
  await db.run(sql`CREATE INDEX guides_created_at_idx ON guides(created_at)`)
  await db.run(
    sql`ALTER TABLE payload_locked_documents_rels ADD guides_id text(36) REFERENCES guides(id) ON DELETE cascade`,
  )
  await db.run(
    sql`CREATE INDEX payload_locked_documents_rels_guides_id_idx ON payload_locked_documents_rels(guides_id)`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX payload_locked_documents_rels_guides_id_idx`)
  await db.run(sql`ALTER TABLE payload_locked_documents_rels DROP COLUMN guides_id`)
  await db.run(sql`DROP TABLE guides`)
}
