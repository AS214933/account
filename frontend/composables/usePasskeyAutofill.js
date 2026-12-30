import { base64URLStringToBuffer, bufferToBase64URLString } from '@simplewebauthn/browser'

// Some password managers provide a credential without PublicKeyCredential.toJSON().
function assertionJSON(credential) {
  if (typeof credential.toJSON === 'function') return credential.toJSON()
  const { id, rawId, type, response, authenticatorAttachment } = credential
  return {
    id,
    rawId: bufferToBase64URLString(rawId),
    type,
    authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
    response: {
      authenticatorData: bufferToBase64URLString(response.authenticatorData),
      clientDataJSON: bufferToBase64URLString(response.clientDataJSON),
      signature: bufferToBase64URLString(response.signature),
      userHandle: response.userHandle ? bufferToBase64URLString(response.userHandle) : undefined
    }
  }
}

export function usePasskeyAutofill(challenge, busy, submit) {
  const active = computed(() => {
    const step = challenge.value
    if (busy.value || step?.component !== 'ak-stage-identification') return null
    const options = step.passkey_challenge
    // Only the discoverable-credential challenge is suitable for autofill.
    return options?.challenge && !options.allowCredentials?.length ? options : null
  })
  const eligible =
    window.isSecureContext &&
    !!navigator.credentials?.get &&
    typeof window.PublicKeyCredential?.isConditionalMediationAvailable === 'function'
  // Include the autocomplete token when the input first appears, before focus.
  const supported = ref(eligible)
  const available = computed(() => supported.value && !!active.value)
  let pending
  function cancel() {
    pending?.abort()
    pending = undefined
  }
  // A separate signal per challenge prevents an old availability check or
  // password manager response from racing a manual sign-in or the next step.
  watch(
    active,
    async (options, _, onCleanup) => {
      if (!options || !eligible) return
      pending = new AbortController()
      const { signal } = pending
      onCleanup(cancel)
      let assertion
      try {
        const canAutofill = await window.PublicKeyCredential.isConditionalMediationAvailable()
        if (signal.aborted || active.value !== options) return
        supported.value = canAutofill
        if (!canAutofill) return
        await nextTick()
        if (signal.aborted || active.value !== options) return
        const credential = await navigator.credentials.get({
          mediation: 'conditional',
          signal,
          publicKey: {
            ...options,
            challenge: base64URLStringToBuffer(options.challenge)
          }
        })
        if (!credential || credential.type !== 'public-key' || signal.aborted) return
        assertion = assertionJSON(credential)
      } catch {
        // Dismissal and unsupported extensions must leave password login usable.
        return
      }
      if (!signal.aborted && active.value === options) await submit({ passkey: assertion })
    },
    { flush: 'post' }
  )
  window.addEventListener('pagehide', cancel)
  onScopeDispose(() => {
    cancel()
    window.removeEventListener('pagehide', cancel)
  })
  return { available, cancel }
}
