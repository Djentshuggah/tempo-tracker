export const defaultNights = Array.from({length:7},()=>({purpose:'',time:'',items:[]}))

export function resolveWeek(base,revisions,monday){
  const result={...base}
  for(const start of Object.keys(revisions.recurring||{}).sort()){
    if(start<=monday) Object.assign(result,revisions.recurring[start])
  }
  return Object.assign(result,revisions.once?.[monday])
}

export function applyChange(revisions,monday,scope,changes){
  const timeline=revisions[scope] ||= {}
  timeline[monday]={...timeline[monday],...changes}
  if(scope==='recurring' && revisions.once?.[monday]){
    for(const key of Object.keys(changes)) delete revisions.once[monday][key]
  }
}

export function eveningWeek(dates, workouts, checks, nights=defaultNights) {
  const used=new Set()
  const logged = workouts.filter(w => dates.includes(w.date))
  return nights.map(({purpose,items,time}, index) => {
    const date = dates[index]
    const tasks = items.map(({title,detail,id,plan}) => {
      const linked=plan && (logged.find(w=>!used.has(w) && w.plan===plan) ||
        logged.find(w=>!used.has(w) && !w.plan && w.type==='Strength' && w.date===date))
      if(linked)used.add(linked)
      const key = date + '/' + id
      return { key, title, detail, plan, linked, done: Boolean(linked || checks[key]) }
    })
    return { date, purpose, time, tasks, done: tasks.length > 0 && tasks.every(task => task.done) }
  })
}
