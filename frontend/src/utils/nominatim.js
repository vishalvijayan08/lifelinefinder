let requestQueue = Promise.resolve()
let lastRequestAt = 0

function fetchNominatim(url) {
  const request = requestQueue.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastRequestAt))
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
    lastRequestAt = Date.now()
    const response = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new Error(payload.detail || `Location service returned ${response.status}.`)
    }
    return response.json()
  })
  requestQueue = request.catch(() => {})
  return request
}

export function localityFromAddress(result) {
  const address = result?.address ?? {}
  const locality = address.city || address.town || address.village || address.municipality || address.county || address.suburb || address.city_district || address.state_district
  const state = address.state
  if (locality) return [locality, state && state !== locality ? state : null].filter(Boolean).join(', ')
  return String(result?.display_name ?? '').split(',').slice(0, 2).map((part) => part.trim()).filter(Boolean).join(', ')
}

export async function searchNominatimPlace(query) {
  const params = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '1' })
  const results = await fetchNominatim(`/api/locations/search?${params}`)
  const first = results[0]
  if (!first) throw new Error('No matching place was found. Try a nearby town or district.')
  const latitude = Number(first.lat)
  const longitude = Number(first.lon)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error('The location service returned invalid coordinates.')
  return { latitude, longitude, placeName: localityFromAddress(first) || first.display_name || query }
}

export async function reverseNominatim(latitude, longitude) {
  const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), format: 'jsonv2', addressdetails: '1', zoom: '10' })
  const result = await fetchNominatim(`/api/locations/reverse?${params}`)
  return localityFromAddress(result)
}
