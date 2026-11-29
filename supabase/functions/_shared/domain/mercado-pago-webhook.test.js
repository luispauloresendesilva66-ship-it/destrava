import { describe, expect, it } from 'vitest'
import { parseSignatureHeader, resolveSubscriptionStatus, validateMercadoPagoSignature } from './mercado-pago-webhook.js'

async function sign(manifest, secret) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(manifest))
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

describe('Mercado Pago webhook signature', () => {
  it('parses ts and v1 fields', () => {
    expect(parseSignatureHeader('ts=123,v1=abcdef')).toEqual({ timestamp: '123', signature: 'abcdef' })
  })
  it('rejects malformed headers', () => {
    expect(parseSignatureHeader('invalid')).toBeNull()
    expect(parseSignatureHeader('ts=123')).toBeNull()
  })
  it('accepts the expected canonical HMAC manifest', async () => {
    const secret = 'local-test-secret'
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = await sign(`id:12345;request-id:req-abc;ts:${timestamp};`, secret)
    await expect(validateMercadoPagoSignature({
      xSignature: `ts=${timestamp},v1=${signature}`, xRequestId: 'req-abc', dataId: '12345', secret,
    })).resolves.toBe(true)
  })
  it('rejects changed IDs, request IDs and secrets', async () => {
    const secret = 'local-test-secret'
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = await sign(`id:12345;request-id:req-abc;ts:${timestamp};`, secret)
    const args = { xSignature: `ts=${timestamp},v1=${signature}`, xRequestId: 'req-abc', dataId: '12345', secret }
    await expect(validateMercadoPagoSignature({ ...args, dataId: '999' })).resolves.toBe(false)
    await expect(validateMercadoPagoSignature({ ...args, xRequestId: 'other' })).resolves.toBe(false)
    await expect(validateMercadoPagoSignature({ ...args, secret: 'wrong' })).resolves.toBe(false)
  })
  it('rejects signatures outside the five-minute replay window', async () => {
    const secret = 'local-test-secret'
    const timestamp = String(Math.floor(Date.now() / 1000) - 601)
    const signature = await sign(`id:12345;request-id:req-abc;ts:${timestamp};`, secret)
    await expect(validateMercadoPagoSignature({
      xSignature: `ts=${timestamp},v1=${signature}`, xRequestId: 'req-abc', dataId: '12345', secret,
    })).resolves.toBe(false)
  })
  it('fails closed when required inputs are missing', async () => {
    await expect(validateMercadoPagoSignature({ xSignature: '', xRequestId: '', dataId: '', secret: '' })).resolves.toBe(false)
  })
})

describe('subscription webhook lifecycle', () => {
  it('does not reactivate a locally cancelled subscription from a delayed authorization', () => {
    expect(resolveSubscriptionStatus('authorized', 'cancelled', true)).toBe('cancelled')
  })
  it('does not reactivate an expired subscription from a delayed authorization', () => {
    expect(resolveSubscriptionStatus('authorized', 'expired', false)).toBe('expired')
  })
  it('preserves a scheduled cancellation when provider reports authorization', () => {
    expect(resolveSubscriptionStatus('authorized', 'authorized', true)).toBe('cancelled')
  })
  it('accepts provider authorization when no cancellation exists', () => {
    expect(resolveSubscriptionStatus('authorized', 'pending', false)).toBe('authorized')
  })
  it('maps both provider cancellation spellings and pause states', () => {
    expect(resolveSubscriptionStatus('canceled', 'authorized')).toBe('cancelled')
    expect(resolveSubscriptionStatus('cancelled', 'authorized')).toBe('cancelled')
    expect(resolveSubscriptionStatus('paused', 'authorized')).toBe('paused')
  })
})
