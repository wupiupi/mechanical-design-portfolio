import { setSetting, db } from './store.js'
import { hashPassword } from './security.js'
const password = process.env.ADMIN_PASSWORD
if (!password || password.length < 12 || password.length > 1024) {
  console.error('Set ADMIN_PASSWORD to a unique password of at least 12 characters.')
  process.exit(1)
}
setSetting('adminPassword', hashPassword(password))
db.exec('DELETE FROM sessions')
console.log('Administrator password saved. Existing sessions were revoked.')
