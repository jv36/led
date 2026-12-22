import { defineEventHandler } from 'h3'
import { getSavedStars } from '#server/utils/repo'
import {
  calendarHost,
  calendarType,
  getActiveCalendar,
  getBusStops,
  getBusy,
  getCalendars,
  getNight,
  getNpm,
  getPlanes,
  getPresets,
  getScreen,
  getWeather,
} from '#server/utils/settings'

// Everything the settings and control pages show. Calendar links are private, so only their hosts are returned.
export default defineEventHandler(async () => {
  const [stars, weather, planes, calendars, active, night, presets, screen, busy, npm, busStops] = await Promise.all([
    getSavedStars(),
    getWeather(),
    getPlanes(),
    getCalendars(),
    getActiveCalendar(),
    getNight(),
    getPresets(),
    getScreen(),
    getBusy(),
    getNpm(),
    getBusStops(),
  ])
  return {
    repo: stars?.repo ?? null,
    weather: weather ?? { name: null, lat: null, lon: null },
    planes,
    calendars: calendars.map((c) => ({ id: c.id, name: c.name, host: calendarHost(c.url), type: calendarType(c) })),
    activeCalendar: active?.id ?? null,
    night: night ?? { enabled: false, off: '23:00', on: '07:00' },
    presets,
    screen,
    busy,
    npm,
    bus: { stops: busStops },
  }
})
