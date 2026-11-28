import { cookies, headers } from 'next/headers'
import type { Payload } from 'payload'
import { findProductContext, type ProductContext } from '../auth/context'

/**
 * The signed-in person from a browser session only. Consent never accepts a bearer token, so a read-only or agent
 * token cannot mint itself a broader grant.
 */
export async function consentContext(): Promise<ProductContext | null> {
  if ((await headers()).has('authorization')) return null
  return findProductContext()
}

/**
 * True for a cross-site navigation that carries a session cookie: Payload ignores the cookie on cross-site requests, so
 * the consent screen asks for one same-site click instead of a second sign-in.
 */
export async function needsSameSiteHop(payload: Payload): Promise<boolean> {
  if ((await headers()).get('sec-fetch-site') !== 'cross-site') return false
  return (await cookies()).has(`${payload.config.cookiePrefix}-token`)
}
