import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseDocument } from 'yaml'
import { planLogin } from '../scripts/plan-authentik-login.mjs'
import { flows } from '../shared/portal.ts'

function snapshot() {
  const login = [flows.login, flows.passkey].map((slug, index) => ({
    pk: '01234567-89ab-4cde-8fab-0123456789a' + index,
    component: 'ak-stage-user-login-form',
    session_duration: 'hours=4',
    remember_me_offset: 'seconds=0',
    flow_set: [{ slug }]
  }))
  const validation = [
    {
      pk: '01234567-89ab-4cde-8fab-0123456789a2',
      component: 'ak-stage-authenticator-validate-form',
      flow_set: [{ slug: flows.login }],
      device_classes: ['static', 'webauthn', 'totp', 'duo', 'email']
    }
  ]
  return { login, validation }
}

test('email setup is a one-time import with no credentials or active setup link', async () => {
  const doc = parseDocument(await readFile('authentik/h11-email-mfa.yaml', 'utf8'))
  assert.deepEqual(doc.errors, [])
  const { metadata, entries } = doc.toJS()
  assert.equal(metadata.labels['blueprints.goauthentik.io/instantiate'], 'false')
  assert.equal(entries.length, 6)
  assert.ok(entries.every((entry) => entry.state === 'must_created'))
  const [flow, stage, binding, owner, flowGuard, stageGuard] = entries
  assert.equal(flow.identifiers.slug, 'h11-email-mfa-setup')
  assert.equal(flow.identifiers.slug, flows.emailMfa)
  assert.equal(flow.attrs.authentication, 'require_authenticated')
  assert.equal(flow.attrs.designation, 'stage_configuration')
  assert.equal(stage.model, 'authentik_stages_authenticator_email.authenticatoremailstage')
  assert.equal(stage.identifiers.name, 'h11-email-mfa')
  assert.equal(stage.attrs.use_global_settings, false)
  assert.ok(!('password' in stage.attrs || 'configure_flow' in stage.attrs))
  assert.equal(stage.attrs.token_expiry, 'minutes=5')
  for (const field of ['host', 'port', 'username', 'use_tls', 'use_ssl', 'timeout', 'from_address']) {
    const attr = doc.getIn(['entries', 1, 'attrs', field], true)
    assert.equal(attr.tag, '!AtIndex')
    assert.equal(attr.items[0].tag, '!FindObject')
    assert.deepEqual(stage.attrs[field], [
      ['authentik_stages_email.emailstage', ['name', 'h11-public-email-activation']],
      field
    ])
  }
  assert.equal(binding.identifiers.stage, stage.id)
  assert.equal(binding.identifiers.target, flow.id)
  assert.equal(binding.attrs.re_evaluate_policies, true)
  assert.equal(owner.attrs.execution_logging, false)
  assert.equal(flowGuard.identifiers.target, flow.id)
  assert.equal(stageGuard.identifiers.target, binding.id)
  for (const guard of [flowGuard, stageGuard]) {
    assert.equal(guard.identifiers.policy, owner.id)
    assert.equal(guard.attrs.enabled, true)
    assert.equal(guard.attrs.failure_result, false)
  }
})

test('session planning has no implicit duration and proposes only the offset with its inverse', () => {
  const input = snapshot()
  assert.deepEqual(planLogin(input).proposals, [])
  const plan = planLogin(input, 7)
  assert.equal(plan.mode, 'review-only')
  assert.equal(plan.proposals.length, 2)
  assert.deepEqual(plan.review, [])
  for (const [i, item] of plan.proposals.entries()) {
    assert.equal(item.path, '/api/v3/stages/user_login/' + input.login[i].pk + '/')
    assert.deepEqual(item.patch, { remember_me_offset: 'days=7' })
    assert.deepEqual(item.rollback, { remember_me_offset: 'seconds=0' })
  }
  assert.deepEqual(input, snapshot())
  for (const bad of [0, -1, 0.5, NaN, '30']) assert.throws(() => planLogin(input, bad))
})

test('one common sign-in stage is proposed once, shared enrollment and existing offsets are preserved', () => {
  const input = snapshot()
  const passkey = input.login.pop()
  input.login[0].flow_set.push(...passkey.flow_set)
  assert.equal(planLogin(input, 7).proposals.length, 1)
  input.login[0].flow_set.push({ slug: flows.register })
  assert.equal(planLogin(input, 7).proposals.length, 0)
  input.login[0].flow_set.pop()
  input.login[0].remember_me_offset = 'days=1'
  assert.equal(planLogin(input, 7).proposals.length, 0)
  input.login[0].component = 'ak-stage-identification-form'
  assert.throws(() => planLogin(input, 7))
})

test('email may be appended only on an unambiguous password-flow validator, preserving every other class', () => {
  const input = snapshot()
  const validation = input.validation[0]
  validation.device_classes.pop()
  const [proposal] = planLogin(input).proposals
  assert.deepEqual(proposal.patch, { device_classes: snapshot().validation[0].device_classes })
  assert.deepEqual(proposal.rollback, { device_classes: validation.device_classes })
  validation.flow_set.push({ slug: flows.passkey })
  assert.equal(planLogin(input).proposals.length, 0)
  assert.ok(planLogin(input).review.some((r) => r.reason === 'check-mfa-binding'))
  input.validation = []
  assert.equal(planLogin(input).proposals.length, 0)
})
