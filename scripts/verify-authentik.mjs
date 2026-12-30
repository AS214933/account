// Offline compatibility check against the two JSON documents for the target authentik version.
// No privileged API, credentials, network connection or write to an instance is used.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseDocument } from 'yaml'
import Ajv from 'ajv'

const [, , openApiFile, blueprintFile] = process.argv
assert.ok(
  openApiFile && blueprintFile,
  'Expected two local files: OpenAPI JSON and blueprint schema JSON'
)
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
const api = await readJson(openApiFile)
const schema = await readJson(blueprintFile)
assert.equal(api.info.title, 'authentik')
assert.ok(schema.title.includes(api.info.version), 'Use matching API and blueprint versions')
const models = api.components.schemas

const endpoints = {
  '/core/users/me/': ['get'],
  '/core/applications/': ['get'],
  '/core/authenticated_sessions/': ['get', 'user__username'],
  '/core/authenticated_sessions/{uuid}/': ['delete'],
  '/authenticators/all/': ['get'],
  '/stages/all/user_settings/': ['get'],
  '/stages/user_login/': ['get'],
  '/stages/user_login/{stage_uuid}/': ['patch'],
  '/stages/authenticator/email/': ['get'],
  '/stages/authenticator/validate/': ['get'],
  '/stages/authenticator/validate/{stage_uuid}/': ['patch'],
  '/sources/user_connections/all/': ['get', 'user'],
  '/sources/user_connections/all/{id}/': ['delete'],
  '/sources/all/user_settings/': ['get'],
  '/flows/executor/{flow_slug}/': ['get', 'query'],
  ...Object.fromEntries(
    ['totp', 'webauthn', 'static', 'email', 'duo'].map((name) => [
      '/authenticators/' + name + '/{id}/',
      ['delete']
    ])
  )
}
for (const [path, [verb, filter]] of Object.entries(endpoints)) {
  const method = api.paths[path]?.[verb]
  assert.ok(method, verb + ' ' + path)
  if (filter)
    assert.ok(
      method.parameters.some((item) => item.name === filter),
      path + ' ' + filter
    )
}
assert.ok(
  api.paths['/flows/executor/{flow_slug}/'].post.parameters.some((item) => item.name === 'query')
)
function fields(model, names) {
  for (const field of names.split(' ').filter(Boolean)) {
    assert.ok(Object.hasOwn(models[model]?.properties ?? {}, field), model + '.' + field)
  }
}
fields('SessionUser', 'user')
fields('UserSelf', 'pk username name is_active email avatar is_superuser groups')
fields('UserSelfGroups', 'name')
fields(
  'Application',
  'pk name group launch_url open_in_new_tab meta_icon_url meta_hide meta_description'
)
fields('UserSourceConnection', 'pk source_obj user created')
fields('UserSetting', 'object_uid component title configure_url icon_url')
fields('FlowSet', 'slug')
fields('UserLoginStage', 'pk flow_set session_duration remember_me_offset')
fields('PatchedUserLoginStageRequest', 'remember_me_offset')
fields('AuthenticatorValidateStage', 'pk flow_set device_classes')
fields('PatchedAuthenticatorValidateStageRequest', 'device_classes')
assert.ok(models.DeviceClassesEnum.enum.includes('email'))
fields('AuthenticatedSession', 'uuid current user user_agent geo_ip last_ip last_used expires')
fields('Device', 'pk name type confirmed last_used')
fields('StagePrompt', 'field_key label type required initial_value order sub_text choices')
fields('DeviceChallenge', 'device_class device_uid challenge last_used')
fields('LoginSource', 'name icon_url challenge')
const stages = {
  identification: [
    'user_fields password_fields pending_user_identifier passwordless_url sources captcha_stage passkey_challenge',
    'uid_field password captcha_token passkey'
  ],
  password: ['pending_user', 'password'],
  prompt: ['fields', ''],
  captcha: ['site_key js_url interactive', 'token'],
  consent: ['header_text token permissions additional_permissions', 'token'],
  email: ['', ''],
  'authenticator-validate': [
    'device_challenges configuration_stages',
    'code selected_challenge selected_stage webauthn duo'
  ],
  'authenticator-static': ['codes', ''],
  'authenticator-email': ['email email_required', 'code'],
  'authenticator-totp': ['config_url', 'code'],
  'authenticator-webauthn': ['registration', 'response'],
  'user-login': ['', 'remember_me'],
  'session-end': ['application_name application_launch_url'],
  autosubmit: ['url attrs'],
  'access-denied': ['error_message'],
  'flow-error': ['request_id'],
  'xak-flow-redirect': ['to final_redirect']
}
for (const [name, [incoming, outgoing]] of Object.entries(stages)) {
  const key = name.startsWith('xak-') ? name : 'ak-stage-' + name
  const lookup = (which) => {
    const reference = models[which].discriminator.mapping[key]
    assert.ok(reference, which + ' ' + key)
    return reference.split('/').at(-1)
  }
  fields(lookup('ChallengeTypes'), 'component ' + incoming)
  if (outgoing !== undefined) fields(lookup('FlowChallengeResponseRequest'), 'component ' + outgoing)
}
const ajv = new Ajv({ strict: false, validateFormats: false, allErrors: true })
const modelFor = (model) => {
  const def = schema.definitions['model_' + model]
  assert.ok(def, 'Unknown model ' + model)
  return { ...def, additionalProperties: false }
}
async function validateBlueprint(file) {
  const blueprint = parseDocument(await readFile(file, 'utf8'))
  assert.deepEqual(blueprint.errors, [])
  for (const warning of blueprint.warnings)
    assert.match(warning.message, /Unresolved tag: !(FindObject|AtIndex|Find|KeyOf)\b/)
  const parsed = blueprint.toJS()
  const ids = new Map()
  for (const [index, entry] of parsed.entries.entries()) {
    const def = modelFor(entry.model)
    const values = { ...entry.identifiers, ...entry.attrs }
    for (const [section, obj] of Object.entries({
      identifiers: entry.identifiers,
      attrs: entry.attrs
    })) {
      for (const key of Object.keys(obj ?? {})) {
        const node = blueprint.getIn(['entries', index, section, key], true)
        if (!node.tag) continue
        // Resolve only the non-secret, same-field SMTP references used by the
        // dedicated setup stage. The importer reads the real values server-side.
        if (node.tag === '!AtIndex') {
          assert.equal(entry.model, 'authentik_stages_authenticator_email.authenticatoremailstage')
          assert.equal(section, 'attrs')
          assert.ok(
            ['host', 'port', 'username', 'use_tls', 'use_ssl', 'timeout', 'from_address'].includes(key)
          )
          assert.equal(node.items[0].tag, '!FindObject')
          const source = 'authentik_stages_email.emailstage'
          assert.deepEqual(obj[key], [[source, ['name', 'h11-public-email-activation']], key])
          const type = modelFor(source).properties[key].type
          assert.equal(type, def.properties[key].type)
          values[key] = { boolean: false, string: 'fixture@example.org', integer: 10 }[type]
          continue
        }
        assert.equal(def.properties[key].format, 'uuid')
        let target
        if (node.tag === '!KeyOf') {
          target = ids.get(obj[key])
          assert.ok(target, 'Missing or forward reference ' + obj[key])
        } else {
          assert.equal(node.tag, '!Find')
          const [model, [field, value]] = obj[key]
          assert.ok(modelFor(model).properties[field])
          assert.equal(value, 'default-password-change-prompt')
          target = model
        }
        if (key === 'target' && entry.model === 'authentik_policies.policybinding')
          assert.ok(['authentik_flows.flow', 'authentik_flows.flowstagebinding'].includes(target))
        else if (key === 'target' || key === 'configure_flow')
          assert.equal(target, 'authentik_flows.flow')
        if (key === 'policy') assert.equal(target, 'authentik_policies_expression.expressionpolicy')
        if (key === 'stage') assert.ok(target.startsWith('authentik_stages_'))
        // The importer resolves these references to database primary keys on the target instance.
        values[key] = '00000000-0000-4000-8000-000000000000'
      }
    }
    assert.ok(ajv.validate(def, values), entry.model + ' ' + ajv.errorsText())
    if (entry.id) {
      assert.ok(!ids.has(entry.id), 'Duplicate blueprint id')
      ids.set(entry.id, entry.model)
    }
  }
  return parsed.entries.length
}
const entries =
  (await validateBlueprint('authentik/h11-email-recovery.yaml')) +
  (await validateBlueprint('authentik/h11-email-mfa.yaml'))
console.log(
  'authentik ' +
    api.info.version +
    ' · ' +
    Object.keys(endpoints).length +
    ' API paths · ' +
    Object.keys(stages).length +
    ' challenge types · ' +
    entries +
    ' blueprint entries OK'
)
