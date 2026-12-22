import { defineEventHandler, getQuery } from 'h3'

// Place search: Open-Meteo for town/city names (weather), Photon/OSM for street addresses (planes).
interface OpenPlace {
  name: string
  country?: string
  admin1?: string
  latitude: number
  longitude: number
}
interface PhotonFeature {
  geometry?: { coordinates?: [number, number] }
  properties?: {
    name?: string
    street?: string
    housenumber?: string
    postcode?: string
    city?: string
    locality?: string
    district?: string
    country?: string
  }
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const q = String(query.q ?? '').trim()
  if (q.length < 2) return []
  if (query.address) {
    const res = await $fetch<{ features?: Array<PhotonFeature> }>('https://photon.komoot.io/api/', {
      query: { q, limit: 6, lang: 'en' },
      headers: { 'User-Agent': 'pi-led' },
    })
    return (res.features ?? [])
      .map((f) => {
        const coords = f.geometry?.coordinates
        const p = f.properties ?? {}
        if (!coords) return null
        const street = [p.housenumber, p.street].filter(Boolean).join(' ') || p.name
        const label = [...new Set([street, p.locality ?? p.city, p.postcode, p.country].filter(Boolean))].join(', ')
        return { name: label || `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`, lat: coords[1], lon: coords[0] }
      })
      .filter((p): p is { name: string; lat: number; lon: number } => p !== null)
  }
  const res = await $fetch<{ results?: Array<OpenPlace> }>('https://geocoding-api.open-meteo.com/v1/search', {
    query: { name: q, count: 6, language: 'en' },
  })
  return (res.results ?? []).map((p) => ({
    name: [p.name, p.admin1, p.country].filter(Boolean).join(', '),
    lat: p.latitude,
    lon: p.longitude,
  }))
})
