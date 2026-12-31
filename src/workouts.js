export function dateKey(date = new Date()) {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid date')
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function localDay(key) {
  // Local noon avoids UTC date shifts and daylight saving transitions at midnight.
  const date = new Date(`${key}T12:00:00`)
  if (dateKey(date) !== key) throw new RangeError('Invalid calendar day')
  return date
}

export function shiftDay(key, offset) {
  const date = localDay(key)
  date.setDate(date.getDate() + offset)
  return dateKey(date)
}

export function weekDays(key) {
  const weekday = localDay(key).getDay() || 7
  return Array.from({ length: 7 }, (_, i) => shiftDay(key, i + 1 - weekday))
}

export function weekSummary(workouts, key) {
  const days = new Set(weekDays(key))
  const active = new Set()
  let count = 0
  let minutes = 0
  for (const workout of workouts) {
    if (!days.has(workout.date)) continue
    active.add(workout.date)
    minutes += workout.minutes
    count++
  }
  return { count, minutes, activeDays: active.size }
}

export function validate(records) {
  if (!Array.isArray(records)) throw new TypeError('Expected a workout list')
  const ids = new Set()
  for (const record of records) {
    const { id, date, time, minutes, title, type, notes } = record
    if (typeof id !== 'string' || !id || ids.has(id) ||
        !Number.isSafeInteger(minutes) || minutes < 1 ||
        typeof title !== 'string' || typeof type !== 'string' || typeof notes !== 'string' ||
        typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new TypeError('Invalid workout')
    }
    localDay(date)
    ids.add(id)
  }
  return records
}

export function historyStats(records, anchor, today, goal) {
  const month = anchor.slice(0,7)
  const year = month.slice(0,4)
  const next = new Date(month+'-01T12:00:00')
  next.setMonth(next.getMonth()+1)
  const cutoff = dateKey(next) < today ? dateKey(next) : today
  const boundary = weekDays(cutoff)[0]
  const start = shiftDay(boundary,-364)
  const end = shiftDay(boundary,-1)
  const weeks = Array(52).fill(0)
  const months = Array(12).fill(0)
  const day = key => Date.parse(key+'T00:00:00Z')/86400000
  const firstDay = day(start)
  let tracked = 0, best = 0, run = 0, hits = 0
  for (const {date} of records) {
    if (date > today) continue
    if (date.slice(0,4) === year) months[Number(date.slice(5,7))-1]++
    if (date >= boundary) continue
    if (date < start) {
      tracked = 52
      continue
    }
    const index = Math.floor((day(date)-firstDay)/7)
    weeks[index]++
    tracked = Math.max(tracked,52-index)
  }
  for (const count of weeks) {
    if (goal && count >= goal) {
      hits++
      best = Math.max(best,++run)
    } else run = 0
  }
  return {months,start,end,tracked,hits,best}
}
