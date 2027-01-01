import test from 'node:test'
import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'

const root = new URL('../authentik/custom-templates/email/', import.meta.url)
const templates = [
  'base.html',
  'email_otp.html',
  'email_otp.txt',
  'account_confirmation.html',
  'account_confirmation.txt',
  'password_reset.html',
  'password_reset.txt',
  'invitation.html',
  'invitation.txt',
  'event_notification.html',
  'event_notification.txt',
  'setup.html',
  'setup.txt'
]

test('Hyperion 11 Authentik email templates are complete and self-contained', async () => {
  for (const name of templates) {
    const file = new URL(name, root)
    await access(file, constants.R_OK)
    const content = await readFile(file, 'utf8')
    assert.match(content, /Hyperion 11|HYPERION 11/)
    assert.doesNotMatch(content, /<script\b|@import\b|fonts\.googleapis\.com/i)
  }

  const base = await readFile(new URL('base.html', root), 'utf8')
  assert.match(base, /sso\.haori\.ink/)
  for (const color of ['#021e68', '#0166d3', '#f0fa79', '#f5f7fb', '#bac9e2']) {
    assert.match(base.toLowerCase(), new RegExp(color))
  }
  assert.match(base, /cid:logo/)
})
