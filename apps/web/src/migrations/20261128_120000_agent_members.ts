import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

// every existing member is a human; agents are token-only staff members with an optional description
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`users\` ADD \`kind\` text DEFAULT 'human' NOT NULL;`)
  await db.run(sql`CREATE INDEX \`users_kind_idx\` ON \`users\` (\`kind\`);`)
  await db.run(sql`ALTER TABLE \`users\` ADD \`description\` text;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`users_kind_idx\`;`)
  await db.run(sql`ALTER TABLE \`users\` DROP COLUMN \`description\`;`)
  await db.run(sql`ALTER TABLE \`users\` DROP COLUMN \`kind\`;`)
}
