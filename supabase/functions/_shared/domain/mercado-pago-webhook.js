// Mercado Pago Webhooks signature validation (HMAC-SHA256).
// Manifest format: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
export function parseSignatureHeader(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const parts = Object.fromEntries(
    value.split(',').map((part) => {
      const index = part.indexOf('=')
      return index < 1 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()]
    }).filter(([key, item]) => key && item),
  )
  return parts.ts && parts.v1 ? { timestamp: parts.ts, signature: parts.v1 } : null
}

function safeEqualHex(left, right) {
  if (!/^[a-f0-9]+$/i.test(left) || !/^[a-f0-9]+$/i.test(right) || left.length !== right.length) return false
  let mismatch = 0
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return mismatch === 0
}

export async function validateMercadoPagoSignature({
  xSignature,
  xRequestId,
  dataId,
  secret,
  cryptoProvider = globalThis.crypto,
}) {
  const parsed = parseSignatureHeader(xSignature)
  if (!parsed || !xRequestId || !dataId || !secret || !cryptoProvider?.subtle) return false
  // Mercado Pago timestamps are Unix seconds. Reject stale/future signatures to limit replay.
  const timestamp = Number(parsed.timestamp)
  const nowSeconds = Math.floor(Date.now() / 1000)
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > 5 * 60) return false
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${xRequestId};ts:${parsed.timestamp};`
  const encoder = new TextEncoder()
  const key = await cryptoProvider.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const digest = await cryptoProvider.subtle.sign('HMAC', key, encoder.encode(manifest))
  const expected = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return safeEqualHex(expected, parsed.signature)
}


/**
 * Resolve a provider status without allowing a delayed authorization event to
 * undo a cancellation or an already-expired subscription in our own database.
 */
export function resolveSubscriptionStatus(providerStatus, localStatus, cancelAtPeriodEnd = false) {
  const mapped = providerStatus === 'authorized' ? 'authorized'
    : providerStatus === 'paused' ? 'paused'
    : ['canceled', 'cancelled'].includes(providerStatus) ? 'cancelled'
    : providerStatus === 'expired' ? 'expired' : 'pending'

  if (mapped === 'authorized' && (localStatus === 'cancelled' || localStatus === 'expired' || cancelAtPeriodEnd)) {
    return localStatus === 'expired' ? 'expired' : 'cancelled'
  }
  return mapped
}
