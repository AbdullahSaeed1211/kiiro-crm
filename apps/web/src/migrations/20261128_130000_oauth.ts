import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

const timestamps = `updated_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
  created_at text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL`

const tables = {
  oauth_clients: `client_id text NOT NULL, client_name text NOT NULL, redirect_uris text, issued_at numeric NOT NULL`,
  oauth_grants: `client_id text NOT NULL, client_name text NOT NULL,
    user_id text(36) NOT NULL REFERENCES users(id) ON UPDATE no action ON DELETE cascade,
    approved_by_id text(36) NOT NULL REFERENCES users(id) ON UPDATE no action ON DELETE cascade,
    scope text NOT NULL, resource text, redirect_uri text NOT NULL, code_challenge text NOT NULL,
    code_hash text NOT NULL, code_expires_at numeric NOT NULL, code_used_at numeric,
    access_hash text, access_expires_at numeric, refresh_hash text, refresh_expires_at numeric,
    retired_refresh_hashes text, revoked_at numeric`,
}

const indexes = [
  'UNIQUE INDEX oauth_clients_client_id_idx ON oauth_clients(client_id)',
  'INDEX oauth_clients_issued_at_idx ON oauth_clients(issued_at)',
  'INDEX oauth_clients_updated_at_idx ON oauth_clients(updated_at)',
  'INDEX oauth_clients_created_at_idx ON oauth_clients(created_at)',
  'INDEX oauth_grants_client_id_idx ON oauth_grants(client_id)',
  'INDEX oauth_grants_user_idx ON oauth_grants(user_id)',
  'INDEX oauth_grants_approved_by_idx ON oauth_grants(approved_by_id)',
  'INDEX oauth_grants_access_hash_idx ON oauth_grants(access_hash)',
  'INDEX oauth_grants_updated_at_idx ON oauth_grants(updated_at)',
  'INDEX oauth_grants_created_at_idx ON oauth_grants(created_at)',
]

/** OAuth 2.1 authorization server state: registered MCP clients and hashed grants (spec §12 OAuth). */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const [table, columns] of Object.entries(tables)) {
    await db.run(sql.raw(`CREATE TABLE ${table} (id text(36) PRIMARY KEY NOT NULL, ${columns}, ${timestamps})`))
  }
  for (const index of indexes) await db.run(sql.raw(`CREATE ${index}`))
  for (const table of Object.keys(tables)) {
    await db.run(sql.raw(`ALTER TABLE payload_locked_documents_rels ADD ${table}_id text(36) REFERENCES ${table}(id)`))
    await db.run(
      sql.raw(
        `CREATE INDEX payload_locked_documents_rels_${table}_id_idx ON payload_locked_documents_rels(${table}_id)`,
      ),
    )
  }
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  for (const table of Object.keys(tables).toReversed()) {
    await db.run(sql.raw(`DROP INDEX payload_locked_documents_rels_${table}_id_idx`))
    await db.run(sql.raw(`ALTER TABLE payload_locked_documents_rels DROP COLUMN ${table}_id`))
    await db.run(sql.raw(`DROP TABLE ${table}`))
  }
}
