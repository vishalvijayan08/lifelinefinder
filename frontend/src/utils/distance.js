export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

const normalizeMap = {
  'a+ve': 'A+', 'a positive': 'A+', 'a+': 'A+', 'a-ve': 'A-', 'a negative': 'A-', 'a-': 'A-',
  'b+ve': 'B+', 'b positive': 'B+', 'b+': 'B+', 'b-ve': 'B-', 'b negative': 'B-', 'b-': 'B-',
  'ab+ve': 'AB+', 'ab positive': 'AB+', 'ab+': 'AB+', 'ab-ve': 'AB-', 'ab negative': 'AB-', 'ab-': 'AB-',
  'o+ve': 'O+', 'o positive': 'O+', 'o+': 'O+', 'o-ve': 'O-', 'o negative': 'O-', 'o-': 'O-',
}

export function normalizeBloodGroup(value) {
  if (!value) return ''
  const raw = String(value).trim().toLowerCase().replace(/\s+/g, ' ')
  return normalizeMap[raw] || ''
}

export function normalizeDonor(id, data = {}) {
  const rawPhone = String(data.phone ?? data.phoneNumber ?? '').trim()
  const legacyInternational = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/)
  const countryCode = String(data.countryCode ?? legacyInternational?.[1] ?? '+91').trim()
  const phone = (legacyInternational && !data.countryCode ? legacyInternational[2] : rawPhone).replace(/\D/g, '')
  return {
    id,
    fullName: String(data.fullName ?? data.name ?? 'Anonymous donor').trim() || 'Anonymous donor',
    bloodGroup: normalizeBloodGroup(data.bloodGroup ?? data['Blood Group']),
    phone,
    countryCode: countryCode.startsWith('+') ? countryCode : `+${countryCode.replace(/\D/g, '')}`,
    city: String(data.city ?? data.district ?? '').trim(),
    latitude: Number.isFinite(Number(data.latitude)) && data.latitude !== null && data.latitude !== '' ? Number(data.latitude) : null,
    longitude: Number.isFinite(Number(data.longitude)) && data.longitude !== null && data.longitude !== '' ? Number(data.longitude) : null,
    available: typeof data.available === 'boolean' ? data.available : true,
    lastDonatedDate: typeof data.lastDonatedDate === 'string' ? data.lastDonatedDate : '',
    createdAt: data.createdAt ?? null,
  }
}

export function formatFullPhone(donor) {
  const local = String(donor?.phone ?? '').replace(/\D/g, '')
  const code = String(donor?.countryCode ?? '').trim()
  return local ? `${code.startsWith('+') ? code : `+${code.replace(/\D/g, '')}`} ${local}`.trim() : ''
}

export function formatContactLinks(donor) {
  const rawPhone = String(donor?.phone ?? '').trim()
  const phoneDigits = rawPhone.replace(/\D/g, '')
  const countryCode = String(donor?.countryCode ?? '').replace(/\D/g, '')
  let digits = ''

  if (phoneDigits.length === 10) {
    digits = `${countryCode || '91'}${phoneDigits}`
  } else if (countryCode && !phoneDigits.startsWith(countryCode)) {
    digits = `${countryCode}${phoneDigits}`
  } else {
    digits = phoneDigits
  }

  if (!digits) return { digits: '', callUrl: '', whatsappUrl: '', smsUrl: '' }

  const message = `Hello ${donor?.fullName || 'there'}, I found your contact on LifelineFinder. We urgently need ${donor?.bloodGroup || 'blood'} blood in ${donor?.city || 'your area'}. Are you available to donate?`
  const encodedMessage = encodeURIComponent(message)
  return {
    digits,
    callUrl: `tel:+${digits}`,
    whatsappUrl: `https://wa.me/${digits}?text=${encodedMessage}`,
    smsUrl: `sms:+${digits}?body=${encodedMessage}`,
  }
}

const compatibleRecipients = {
  'O-': ['O-'], 'O+': ['O-', 'O+'], 'A-': ['O-', 'A-'], 'A+': ['O-', 'O+', 'A-', 'A+'],
  'B-': ['O-', 'B-'], 'B+': ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'], 'AB+': BLOOD_GROUPS,
}

export function getCompatibleDonorTypes(recipientType) {
  return compatibleRecipients[normalizeBloodGroup(recipientType)] || []
}

export function haversineDistanceKm(a, b) {
  if (a?.latitude == null || a?.longitude == null || b?.latitude == null || b?.longitude == null) return null
  const values = [a.latitude, a.longitude, b.latitude, b.longitude].map(Number)
  if (!values.every(Number.isFinite)) return null
  const [latitudeA, longitudeA, latitudeB, longitudeB] = values
  if (Math.abs(latitudeA) > 90 || Math.abs(latitudeB) > 90 || Math.abs(longitudeA) > 180 || Math.abs(longitudeB) > 180) return null
  const rad = (degrees) => (degrees * Math.PI) / 180
  const dLat = rad(latitudeB - latitudeA)
  const dLon = rad(longitudeB - longitudeA)
  const lat1 = rad(latitudeA)
  const lat2 = rad(latitudeB)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  const boundedH = Math.min(1, Math.max(0, h))
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedH), Math.sqrt(1 - boundedH))
}
