function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function createPinSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return bytesToHex(bytes)
}

export async function hashDonorPin(salt, pin) {
  const encoded = new TextEncoder().encode(`${salt}:${pin}`)
  return bytesToHex(await crypto.subtle.digest('SHA-256', encoded))
}
