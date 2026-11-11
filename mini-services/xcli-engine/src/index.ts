/**
 * XCli engine bootstrap.
 *
 * Boot order matters:
 *   1. prepare database (WAL, busy timeout)
 *   2. load settings (validates + heals persisted JSON)
 *   3. seed the built-in demo account (demo mode always has a pool)
 *   4. start the API + WebSocket server
 *   5. start the queue runner
 */
import { prepareDatabase } from './data/db'
import { db } from './data/db'
import { settings } from './config/settings'
import { DEMO_ACCOUNT_USERNAME, USER_AGENT_POOL } from './config/constants'
import { createAccount } from './data/accounts'
import { encryptSecret } from './utils/crypto'
import { log } from './data/logs'
import { createApiServer, startListening } from './api/server'
import { runner } from './queue/runner'
import { pick } from './utils/random'

async function seedDemoAccount(): Promise<void> {
  const existing = await db.xAccount.findUnique({ where: { username: DEMO_ACCOUNT_USERNAME } })
  if (existing) return
  await db.xAccount.create({
    data: {
      username: DEMO_ACCOUNT_USERNAME,
      displayName: 'حساب المحاكاة المدمج',
      isDemo: true,
      authTokenEnc: encryptSecret('demo-simulated-token-not-real'),
      userAgent: pick(USER_AGENT_POOL),
    },
  })
  await log.info('engine', 'أُنشئ حساب المحاكاة المدمج للوضع التجريبي')
}

async function main(): Promise<void> {
  console.log('[xcli-engine] booting…')
  await prepareDatabase()
  await settings.reload()
  await seedDemoAccount()

  const { http } = createApiServer()
  startListening(http)
  runner.start()

  await log.success('engine', 'انطلق محرك XCli — طابور الوظائف جاهز للاستقبال')
}

main().catch((err) => {
  console.error('[xcli-engine] fatal boot error:', err)
  process.exit(1)
})
