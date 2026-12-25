import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const isGenerate = process.argv.some((arg) => arg.includes('generate'));
const databaseUrl =
  process.env.DATABASE_ADMIN_URL ??
  (isGenerate ? process.env.DATABASE_URL : undefined);

if (!databaseUrl && !isGenerate) {
  throw new Error(
    'DATABASE_ADMIN_URL must be configured in environment for Prisma migrations and management operations',
  );
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'ts-node prisma/seed.ts',
  },
  datasource: {
    url: databaseUrl ?? process.env.DATABASE_URL ?? '',
  },
});
