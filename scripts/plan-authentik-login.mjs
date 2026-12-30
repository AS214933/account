// Offline only. No credentials, HTTP calls, user exports or persistence.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { flows } from '../shared/portal.ts'

const loginFlows = [flows.login, flows.passkey]
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function stages(rows, component) {
  assert.ok(Array.isArray(rows), 'Expected all pages of the stage list, as one array')
  const seen = new Set()
  return rows.map((stage) => {
    assert.ok(uuid.test(stage.pk) && !seen.has(stage.pk), 'Invalid or duplicate stage identifier')
    seen.add(stage.pk)
    assert.equal(stage.component, component)
    assert.ok(Array.isArray(stage.flow_set), 'Missing stage bindings')
    const slugs = stage.flow_set.map((flow) => flow.slug)
    assert.ok(slugs.every((slug) => typeof slug === 'string' && slug.length > 0))
    return { stage, slugs }
  })
}

// Produce reviewable PATCH bodies together with their exact inverses. Shared
// or ambiguous bindings need a separate review before even proposing a change.
export function planLogin({ login, validation }, extraDays) {
  if (extraDays !== undefined)
    assert.ok(Number.isSafeInteger(extraDays) && extraDays > 0, 'Expected positive extra days')
  const sessions = stages(login, 'ak-stage-user-login-form')
  const checks = stages(validation, 'ak-stage-authenticator-validate-form')
  const review = []
  const proposals = []
  const counts = (rows, slug) => rows.filter((r) => r.slugs.includes(slug)).length
  for (const slug of loginFlows)
    if (counts(sessions, slug) !== 1) review.push({ flow: slug, reason: 'check-login-binding' })
  for (const { stage, slugs } of sessions) {
    if (!slugs.some((s) => loginFlows.includes(s))) continue
    const before = stage.remember_me_offset
    const info = { pk: stage.pk, slugs, duration: stage.session_duration, offset: before }
    if (
      new Set(slugs).size !== slugs.length ||
      slugs.some((s) => !loginFlows.includes(s) || counts(sessions, s) !== 1)
    ) {
      review.push({ ...info, reason: 'shared-or-ambiguous-login' })
    } else if (
      typeof stage.session_duration !== 'string' ||
      !stage.session_duration ||
      !/^seconds=0(?:\.0+)?$/.test(before)
    ) {
      review.push({ ...info, reason: 'preserve-existing-or-unknown-duration' })
    } else if (extraDays === undefined) {
      review.push({ ...info, reason: 'choose-extra-days' })
    } else {
      proposals.push({
        ...info,
        path: '/api/v3/stages/user_login/' + stage.pk + '/',
        patch: { remember_me_offset: 'days=' + extraDays },
        rollback: { remember_me_offset: before }
      })
    }
  }
  const candidates = checks.filter(({ slugs }) => slugs.includes(flows.login))
  if (candidates.length !== 1 || candidates[0].slugs.length !== 1) {
    review.push({ flow: flows.login, reason: 'check-mfa-binding' })
  } else {
    const { stage } = candidates[0]
    const existing = stage.device_classes
    if (
      !Array.isArray(existing) ||
      !existing.length ||
      !existing.every((s) => typeof s === 'string' && s.length > 0)
    ) {
      review.push({ pk: stage.pk, reason: 'unknown-device-classes' })
    } else if (!existing.includes('email')) {
      proposals.push({
        pk: stage.pk,
        path: '/api/v3/stages/authenticator/validate/' + stage.pk + '/',
        patch: { device_classes: [...existing, 'email'] },
        rollback: { device_classes: [...existing] }
      })
    }
  }
  return { mode: 'review-only', proposals, review }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, days] = process.argv
  assert.ok(file && process.argv.length <= 4, 'Expected a local stage snapshot and optional extra days')
  const snapshot = JSON.parse(await readFile(file, 'utf8'))
  console.log(
    JSON.stringify(planLogin(snapshot, days === undefined ? undefined : Number(days)), null, 2)
  )
}
