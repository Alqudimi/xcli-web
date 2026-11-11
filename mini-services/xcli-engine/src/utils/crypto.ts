/**
 * Cookie encryption at rest — AES-256-GCM with a key stored next to the
 * database (auto-generated on first boot). The key file must never leave
 * the server.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const KEY_FILE = join(import.meta.dir, '..', '..', '..', '..', 'db', '.xcli-secret-key')

let cachedKey: Buffer | null = null

function loadKey(): Buffer {
  if (cachedKey) return cachedKey
  if (existsSync(KEY_FILE)) {
    cachedKey = Buffer.from(readFileSync(KEY_FILE, 'utf-8').trim(), 'hex')
    return cachedKey
  }
  const raw = randomBytes(32)
  cachedKey = scryptSync(raw.toString('hex'), 'xcli-engine-static-salt', 32)
  writeFileSync(KEY_FILE, cachedKey.toString('hex'), { mode: 0o600 })
  return cachedKey
}

/** Encrypt a secret string into a portable `iv:tag:ciphertext` token. */
export function encryptSecret(plain: string): string {
  const key = loadKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf-8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join(':')
}

/** Decrypt a token produced by {@link encryptSecret}. */
export function decryptSecret(token: string): string {
  const [ivB64, tagB64, dataB64] = token.split(':')
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('malformed secret token')
  const key = loadKey()
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf-8')
}

/** Mask a secret for display: keeps a short head and tail only. */
export function maskSecret(secret: string): string {
  if (secret.length <= 8) return '••••'
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`
}
