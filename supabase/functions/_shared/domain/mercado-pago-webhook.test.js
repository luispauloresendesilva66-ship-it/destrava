import { describe, expect, it } from 'vitest'
import { parseSignatureHeader, validateMercadoPagoSignature } from './mercado-pago-webhook.js'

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

  it('accepts a valid signature for the canonical manifest', async () => {
    const secret = 'local-test-secret'
    const signature = await sign('id:12345;request-id:req-abc;ts:1704908010;', secret)
    await expect(validateMercadoPagoSignature({
      xSignature: `ts=1704908010,v1=${signature}`,
      xRequestId: 'req-abc',
      dataId: '12345',
      secret,
    })).resolves.toBe(true)
  })

  it('rejects altered IDs, request IDs and secrets', async () => {
    const secret = 'local-test-secret'
    const signature = await sign('id:12345;request-id:req-abc;ts:1704908010;', secret)
    const headers = { xSignature: `ts=1704908010,v1=${signature}`, xRequestId: 'req-abc', dataId: '12345', secret }
    await expect(validateMercadoPagoSignature({ ...headers, dataId: '999' })).resolves.toBe(false)
    await expect(validateMercadoPagoSignature({ ...headers, xRequestId: 'other' })).resolves.toBe(false)
    await expect(validateMercadoPagoSignature({ ...headers, secret: 'wrong' })).resolves.toBe(false)
  })

  it('fails closed when required inputs are missing', async () => {
    await expect(validateMercadoPagoSignature({ xSignature: '', xRequestId: '', dataId: '', secret: '' })).resolves.toBe(false)
  })
})
