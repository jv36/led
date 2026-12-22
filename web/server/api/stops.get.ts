import { defineEventHandler, getQuery } from 'h3'

// Stop search for the bus screen: UNIR from TMP's GO Hub open data, and STCP from stcp.pt's API.
interface GoStop {
  _id?: string
  name?: string
  short_name?: string
  municipality_name?: string
  locality_name?: string
  legacy_ids?: Array<string>
  line_ids?: Array<string>
}
interface StopEntry {
  id: string
  name: string
  area: string
  code: string
  ids: Array<string>
  lines: Array<string>
}
interface StcpStop {
  stop_id?: string
  stop_code?: string
  stop_name?: string
  zone_id?: string
}
interface StopResult {
  id: string
  source: 'unir' | 'stcp'
  name: string
  area: string
  code: string
  lines: Array<string>
}

const DAY_MS = 24 * 60 * 60 * 1000
let unirCache: { at: number; stops: Array<StopEntry> } | null = null
const stcpLineCache = new Map<string, { at: number; lines: Array<string> }>()

async function loadUnirStops() {
  if (unirCache && Date.now() - unirCache.at < DAY_MS) return unirCache.stops
  const res = await $fetch<{ data?: Array<GoStop> }>('https://go.tmlmobilidade.pt/hub/api/v1/53JAZ/network/stops', {
    headers: { 'User-Agent': 'pi-led' },
  })
  const stops = (res.data ?? [])
    .map((s) => {
      const id = String(s._id ?? '')
      const legacy = (s.legacy_ids ?? []).map(String)
      return {
        id,
        name: String(s.name || s.short_name || '?'),
        area: [...new Set([s.municipality_name, s.locality_name].filter(Boolean))].join(' · '),
        code: legacy[0] ?? id,
        ids: [id, ...legacy],
        lines: [...new Set((s.line_ids ?? []).map((l) => l.replace(/^\[[^\]]+\]/, '')).filter(Boolean))].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true }),
        ),
      }
    })
    .filter((s) => s.id)
  unirCache = { at: Date.now(), stops }
  return stops
}

async function stcpStopLines(code: string) {
  const hit = stcpLineCache.get(code)
  if (hit && Date.now() - hit.at < DAY_MS) return hit.lines
  try {
    const res = await $fetch<{ routes?: Array<{ number?: string; id?: string }> }>(`https://stcp.pt/api/stops/${encodeURIComponent(code)}`, {
      headers: { 'User-Agent': 'pi-led' },
    })
    const lines = [...new Set((res.routes ?? []).map((r) => String(r.number || r.id || '').trim()).filter((l) => /^[\w-]{1,8}$/.test(l)))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    )
    stcpLineCache.set(code, { at: Date.now(), lines })
    return lines
  } catch {
    return hit?.lines ?? []
  }
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function searchUnir(q: string, stops: Array<StopEntry>): Array<StopResult> {
  const tokens = fold(q).split(/\s+/).filter(Boolean)
  const results: Array<StopEntry & { score: number }> = []
  for (const s of stops) {
    const hay = fold([s.name, s.area, s.code, ...s.ids, ...s.lines].join(' '))
    if (!tokens.every((t) => hay.includes(t))) continue
    const name = fold(s.name)
    const score = name === fold(q) ? 0 : name.startsWith(fold(q)) ? 1 : tokens.every((t) => name.includes(t)) ? 2 : 3
    results.push({ ...s, score })
  }
  return results
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
    .slice(0, 12)
    .map(({ id, name, area, code, lines }) => ({ id, source: 'unir' as const, name, area, code, lines }))
}

async function searchStcp(q: string): Promise<Array<StopResult>> {
  const res = await $fetch<{ results?: Array<StcpStop> }>('https://stcp.pt/api/stops', {
    query: { search: q },
    headers: { 'User-Agent': 'pi-led' },
  })
  const rows = (res.results ?? []).filter((r) => r.stop_code || r.stop_id).slice(0, 8)
  return Promise.all(
    rows.map(async (r) => {
      const code = String(r.stop_code || r.stop_id)
      return {
        id: code,
        source: 'stcp' as const,
        name: String(r.stop_name || code),
        area: r.zone_id ? `Zona ${r.zone_id}` : '',
        code,
        lines: await stcpStopLines(code),
      }
    }),
  )
}

export default defineEventHandler(async (event): Promise<Array<StopResult>> => {
  const q = String(getQuery(event).q ?? '').trim()
  if (q.length < 2) return []
  const [unir, stcp] = await Promise.all([
    loadUnirStops()
      .then((stops) => searchUnir(q, stops))
      .catch(() => []),
    searchStcp(q).catch(() => []),
  ])
  return [...unir, ...stcp]
})
