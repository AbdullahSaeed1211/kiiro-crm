import { asId } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import { checkAuthorization, decideAuthorization, exchangeToken, registerClient } from '../src/oauth'
import { memoryOAuth } from './memory-oauth'

const owner = { id: asId('11111111-1111-4111-8111-111111111111'), role: 'owner' as const }
const verifier = 'a'.repeat(43)
// base64url(SHA-256('a' x 43))
const challenge = 'ZtNPunH49FD35FWYhT5Tv8I7vRKQJ8uxMaL0_9eHjNA'

async function connected() {
  const oauth = memoryOAuth()
  const registered = await registerClient(oauth.deps, { redirect_uris: ['https://app.example.test/cb'] })
  if (!registered.ok) throw new Error('registration failed')
  const query = {
    response_type: 'code',
    client_id: registered.value.client_id,
    redirect_uri: 'https://app.example.test/cb',
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }
  const step = await decideAuthorization(oauth.deps, owner, { query, approve: true })
  if (step.kind !== 'redirect') throw new Error('consent failed')
  const code = new URL(step.location).searchParams.get('code') ?? ''
  const form = { grant_type: 'authorization_code', code, redirect_uri: query.redirect_uri, client_id: query.client_id }
  return { oauth, query, form: { ...form, code_verifier: verifier } }
}

describe('OAuth authorization', () => {
  // A prefix or lookalike redirect URI must never receive a redirect, or the code leaks to another site.
  it('shows an error instead of redirecting to an unregistered redirect URI', async () => {
    const { oauth, query } = await connected()
    for (const redirect_uri of ['https://app.example.test/cb/evil', 'https://app.example.test.evil.test/cb']) {
      expect(await checkAuthorization(oauth.deps, { ...query, redirect_uri })).toEqual({
        kind: 'error',
        reason: 'unregistered_redirect',
      })
    }
  })

  // Two redemptions racing on one code: only one may win, and the race itself revokes the grant.
  it('issues one token pair for concurrent redemptions of a code and revokes the grant', async () => {
    const { oauth, form } = await connected()
    const results = await Promise.all([exchangeToken(oauth.deps, form), exchangeToken(oauth.deps, form)])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(oauth.revocations.map((entry) => entry.reason)).toEqual(['code_reuse'])
    expect([...oauth.grants.values()][0]?.accessHash).toBeNull()
  })

  // A replayed, already-rotated refresh token is the signal of theft: the whole grant must end.
  it('revokes the grant when a rotated refresh token is presented again', async () => {
    const { oauth, form } = await connected()
    const first = await exchangeToken(oauth.deps, form)
    if (!first.ok) throw new Error('exchange failed')
    const refresh = { grant_type: 'refresh_token', refresh_token: first.value.refresh_token, client_id: form.client_id }
    expect((await exchangeToken(oauth.deps, refresh)).ok).toBe(true)
    expect(await exchangeToken(oauth.deps, refresh)).toMatchObject({ ok: false, error: { code: 'invalid_grant' } })
    expect(oauth.revocations.map((entry) => entry.reason)).toEqual(['refresh_reuse'])
  })
})
