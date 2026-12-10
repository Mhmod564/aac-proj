import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../generated/prisma/client.js'

export function connectDatabase(url: string) {
  const adapter = new PrismaPg({
    connectionString: url,
    max: 8,
    connectionTimeoutMillis: 1500,
    statement_timeout: 2000,
    idleTimeoutMillis: 10000,
  })
  const prisma = new PrismaClient({ adapter })
  async function ready() {
    const [row] = await prisma.$queryRaw<Array<{ migrated: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM public._prisma_migrations
        WHERE migration_name = '20261209000100_aac_foundation'
        AND finished_at IS NOT NULL AND rolled_back_at IS NULL)
        AND EXISTS (SELECT 1 FROM public._prisma_migrations WHERE migration_name = '20261210000100_authentication'
          AND finished_at IS NOT NULL AND rolled_back_at IS NULL)
        AND EXISTS (SELECT 1 FROM public._prisma_migrations WHERE migration_name = '20261210000200_aac_services'
          AND finished_at IS NOT NULL AND rolled_back_at IS NULL)
        AND EXISTS (SELECT 1 FROM public._prisma_migrations WHERE migration_name = '20261210000300_provider_assets'
          AND finished_at IS NOT NULL AND rolled_back_at IS NULL)
        AND to_regclass('public.auth_sessions') IS NOT NULL
        AND to_regclass('public.communication_boards') IS NOT NULL AS migrated`
    return row?.migrated === true
  }
  return { prisma, ready, close: () => prisma.$disconnect() }
}
