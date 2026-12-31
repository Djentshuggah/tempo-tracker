import * as vault from './vault.js'
import { dateKey, shiftDay, weekDays, historyStats, weekSummary } from './workouts.js'
import { icon } from './icons.js'
import { eveningWeek, defaultNights, resolveWeek, applyChange } from './evenings.js'

const types = {
  Strength: 'Dumbbell',
  Running: 'Shoe',
  Yoga: 'Lotus',
  Cycling: 'Bike',
  Cardio: 'HeartPulse',
  Other: 'Activity',
}
const main = document.querySelector('#main')
const sheet = document.querySelector('#sheet')
const confirmation = document.querySelector('#confirmation')
const toast = document.querySelector('.toast')
let today = dateKey()
let week = weekDays(today)
let selectedDay = null
let view = 'overview'
let filter = ''
let goal = 0
let workouts = []
let data, batch=false
let timer

const defaults={}
defaultNights.forEach((night,i)=>{defaults['night'+i] = night})
let config, plans, days, nights
const readConfig = () => structuredClone(data.prefs.config || {})
function loadWeek(){
  config = resolveWeek(defaults, readConfig(), week[0])
  days = Object.keys(config).filter(key=>!key.startsWith('night') && config[key])
  plans = Object.fromEntries(days.map(key=>[key,config[key].rows]))
  nights = week.map((_,i)=>config['night'+i])
  if(!days.includes(chosen)) chosen = days[0]
}
const labelFor = id => html(config[id]?.name || id)
const newKey = () => 'u'+(crypto.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2))
const totalSets = day => plans[day].reduce((sum,row)=>sum+row[1],0)
let chosen = formatDate(today,{weekday:'long'})
let session, audioCue
function restoreTraining(){
  const cached = structuredClone(data.prefs.session)
  session = cached?.date === today ? cached : {date:today, duration:cached?.duration || 60, drafts:{}}
  if(week.includes(today) && days.includes(session.chosen)) chosen = session.chosen
}
function persistTraining(){
  session.chosen = chosen
  data.prefs.session=structuredClone(session)
  if(!batch) persist()
}
function draft(){
  return session.drafts[chosen] ||= {sets:[], options:{}}
}
const todayLog = () => workouts.find(w=>w.plan===chosen && w.date===today)
function planLinks(dates){
  return `<div class="plan-links">${days.map(day=>{
    const done = workouts.some(w=>w.plan===day && dates.includes(w.date))
    return `<button data-action="routine" data-day="${day}" aria-pressed="${view==='plan' && chosen===day}">
      <span>${labelFor(day)}<small>${done?'Logged':`${plans[day].length} ${plans[day].length===1?'exercise':'exercises'}`}</small></span>${icon(done?'Check':'ChevronRight',18)}
    </button>`
  }).join('')}</div>`
}
function trainingPage(){
  const live=week.includes(today)
  const heading = `<div class="page-title"><h1>Workouts</h1>
    <div class="week-change">
      <button class="icon-btn" data-action="earlier" aria-label="Previous week">${icon('ChevronLeft',18)}</button>
      <span>${range(week)}</span>
      <button class="icon-btn" data-action="later" aria-label="Next week">${icon('ChevronRight',18)}</button>
    </div></div>
    ${planLinks(week)}
    <div class="plan-tools">
      <button data-action="new-plan">${icon('Plus',16)} Add routine</button>
      ${live?'':'<button data-action="this-week">This week</button>'}
      ${chosen?`<button data-action="edit-plan">${icon('Pencil',15)} Edit routine</button>`:''}
    </div>`
  if(!chosen)return heading+'<p class="empty">Add a routine to get started.</p>'
  const logged = live && todayLog()
  const current = live ? logged?.training || draft() : {sets:[]}
  const count = plans[chosen].reduce((sum,[,n,,,id])=>sum+Array.from({length:n},(_,i)=>current.sets.includes(id+'-'+i)).filter(Boolean).length,0)
  const exercises = plans[chosen].map(([name,sets,reps,muscle,id,weight])=>{
    const hasChoice = name.includes(' OR ')
    return `<article class="exercise">
      <div><strong>${html(name)}</strong><p>${sets} × ${html(reps)}${weight?" · "+html(weight):""}${muscle?" · "+html(muscle):""}</p>
      ${hasChoice?`<select data-option="${id}" aria-label="Exercise option" ${!live || logged?'disabled':''}>${name.split(' OR ').map(a=>`<option ${a===(current.options?.[id])?'selected':''}>${html(a)}</option>`).join('')}</select>`:''}</div>
      <div class="set-buttons">${Array.from({length:sets},(_,s)=>{
        const key = `${id}-${s}`
        const done = current.sets.includes(key)
        return `<button data-action="set" data-key="${key}" aria-pressed="${done}" aria-label="${html(name)} set ${s+1}" ${!live || logged?'disabled':''}>${done?icon('Check',18):s+1}</button>`
      }).join('')}</div></article>`
  }).join('')
  return `${heading}
    <div class="log-title"><h2>${labelFor(chosen)}</h2><span>${live?count+' / ':''}${totalSets(chosen)} sets</span>
      ${live?`<button class="primary" data-action="finish">${logged?'Logged today':'Log today'}</button>`:''}</div>
    ${logged||!live?'':`<div class="rest">
      <div><small id="rest-label">Rest timer</small><b id="remaining"></b></div>
      <button data-action="shorten" aria-label="Subtract 15 seconds">−15</button>
      <button data-action="extend" aria-label="Add 15 seconds">+15</button>
      <button data-action="rest" id="rest-action">Start</button></div>
      <p class="hint">Tap a set to mark it done and start your rest.</p>`}
    <div class="exercise-list">${exercises}</div>
    ${logged||!live?'':`<button class="primary finish" data-action="finish">${icon('Check')} Log ${labelFor(chosen)} workout today</button>`}`
}
function secondsLeft(){
  return session.end ? Math.max(0,Math.ceil((session.end-Date.now())/1000)) : session.duration
}
function tick(){
  if(busy || !session || (!session.end && !document.querySelector("#remaining"))) return
  const seconds = secondsLeft()
  if(session.end && !seconds && !session.alerted){
    session.alerted=true
    persistTraining()
    if(!document.hidden) navigator.vibrate?.([180,100,180])
    if(audioCue?.state==='running'){
      const osc=audioCue.createOscillator(), gain=audioCue.createGain()
      osc.frequency.value=880
      gain.gain.value=.16
      gain.gain.exponentialRampToValueAtTime(.001,audioCue.currentTime+.65)
      osc.connect(gain).connect(audioCue.destination)
      osc.start()
      osc.stop(audioCue.currentTime+.65)
    }
  }
  const display=document.querySelector('#remaining')
  if(!display)return
  display.textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
  document.querySelector('#rest-label').textContent=!seconds?'Rest complete':session.end?'Resting':'Rest timer'
  document.querySelector('#rest-action').textContent=session.end && seconds?'Skip':'Start'
}
function startRest(){
  session.alerted=false
  session.end=Date.now()+session.duration*1000
  if(window.AudioContext){
    try {
      audioCue ||= new AudioContext()
      audioCue.resume().catch(()=>{})
    } catch { /* A visual countdown still works without audio. */ }
  }
}
function trainingAction(action,button){
  const current=draft()
  if(action==='set'){
    const key=button.dataset.key
    if(current.sets.includes(key)){
      current.sets=current.sets.filter(k=>k!==key)
      session.end=null
    }else{
      current.started ||= Date.now()
      current.sets.push(key)
      if(current.sets.length===totalSets(chosen))session.end=null
      else startRest()
    }
  }else if(action==='rest'){
    if(session.end && secondsLeft()) session.end=null
    else startRest()
  }else{
    const delta=action==='extend'?15:-15
    session.duration=Math.min(600,Math.max(15,session.duration+delta))
    if(session.end && secondsLeft()) session.end=Math.min(Date.now()+600000,session.end+delta*1000)
    else session.end=null
  }
  persistTraining()
  render()
}
function finishTraining(){
  if(todayLog())return showWorkout(todayLog())
  const current=draft()
  const completed=current.sets.length
  const notes=plans[chosen].map(([name,n,reps,,id,weight])=>{
    const actual=current.sets.filter(k=>k.startsWith(`${id}-`)).length
    return `${name.includes(' OR ')?current.options?.[id] || name.split(' OR ')[0]:name} — ${completed?actual:n} × ${reps}${weight?" · "+weight:""}`
  }).join('\n')
  const elapsed=current.started?Math.max(1,Math.round((Date.now()-current.started)/60000)):''
  const now=new Date(current.started || Date.now())
  showWorkout({id:'',plan:chosen,type:config[chosen].type,title:config[chosen].name,date:today,time:now.toTimeString().slice(0,5),minutes:elapsed,notes})
}
setInterval(tick,250)


const html = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')

function readData() {
  loadWeek()
  restoreTraining()
  workouts = [...data.records].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  const savedGoal = Number(data.prefs.goal)
  goal = Number.isInteger(savedGoal) && savedGoal >= 1 && savedGoal <= 14 ? savedGoal : 0
}

function formatDate(key, options = { month: 'short', day: 'numeric' }) {
  return new Date(`${key}T12:00:00`).toLocaleDateString('en-US', options)
}

function range(days) {
  const [start, end] = [days[0], days[6]]
  const suffix = end.slice(0, 4) !== today.slice(0, 4) && !days.includes(today)
    ? `, ${end.slice(0, 4)}` : ''
  const last = start.slice(0, 7) === end.slice(0, 7) ? +end.slice(-2) : formatDate(end)
  return `${formatDate(start)} – ${last}${suffix}`
}

function clockTime(time) {
  const [hour, minutes] = time.split(':')
  return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? 'PM' : 'AM'}`
}

function duration(minutes) {
  const hours = Math.floor(minutes / 60)
  if (!hours) return `${minutes}m`
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
}

function renderGoal() {
  const { count, minutes, activeDays } = weekSummary(workouts, week[0])
  const reached = goal && count >= goal
  return `<section class="summary" aria-label="Weekly summary">
    <button class="goal-edit" data-action="goal" aria-label="Edit weekly goal">
      ${icon('Target', 19)} ${!goal ? 'Set weekly goal' : reached ? 'Goal reached' : 'Weekly goal'} ${icon('Pencil', 14)}
    </button>
    <div class="progress-count">
      <strong>${count}</strong>${goal?`<span class="slash">/</span><span class="target">${goal}</span>`:""}
      <span class="units">${(goal || count) === 1 ? 'workout' : 'workouts'}</span>
    </div>
    <div class="meter" role="progressbar" aria-label="Weekly workouts" aria-valuemin="0" aria-valuemax="${goal||1}" aria-valuenow="${Math.min(count, goal)}">
      ${Array.from({length: goal}, (_, n) => `<span class="${n < count ? 'filled' : ''}"></span>`).join('')}
    </div>
    <div class="stats">
      <span>${icon('Clock', 17)} <b>${duration(minutes)}</b> total</span>
      <span>${icon('CalendarCheck2', 18)} <b>${activeDays}</b> active ${activeDays === 1 ? 'day' : 'days'}</span>
    </div>
  </section>`
}

function calendar() {
  return `<div class="week-strip" aria-label="Filter workouts by day" role="group">
    ${week.map(date => {
      const count = workouts.filter(w => w.date === date).length
      const isToday = date === today
      return `<button class="day ${isToday ? 'today' : ''} ${count ? 'done' : ''}"
        data-action="day" data-date="${date}" aria-pressed="${date === selectedDay}"
        ${isToday ? 'aria-current="date"' : ''} ${date > today ? 'disabled' : ''}
        aria-label="${formatDate(date, { dateStyle: 'full' })}, ${count} workout${count === 1 ? '' : 's'}">
        <span>${formatDate(date, { weekday: 'short' })}</span><b>${+date.slice(-2)}</b>
        <span class="day-status">${count ? icon('Check', 12) : ''}</span>
      </button>`
    }).join('')}
  </div>`
}

function workoutRow(w) {
  const date = w.date === today ? 'Today' : w.date === shiftDay(today, -1) ? 'Yesterday' : formatDate(w.date, {weekday: 'short', month: 'short', day: 'numeric'})
  const type = Object.hasOwn(types, w.type) ? w.type : 'Other'
  return `<button class="row" data-action="detail" data-id="${html(w.id)}">
    <span class="type-icon ${type}">${icon(types[type], 25)}</span>
    <span class="row-main"><strong>${html(w.title)}</strong>
      <span class="row-meta">${date}<i></i>${clockTime(w.time)}</span>
    </span>
    <span class="type-label ${type}">${type}</span>
    <span class="row-time">${icon('Clock', 16)} ${w.minutes} min</span>
    ${icon('ChevronRight', 19)}
  </button>`
}

function filterButton() {
  return `<label class="filter${filter ? ' active' : ''}">${icon('ListFilter', 17)}
    ${filter || 'All types'} ${icon('ChevronDown', 15)}
    <select aria-label="Filter by workout type" id="filter">
      <option value="">All types</option>
      ${Object.keys(types).map(type => `<option ${filter === type ? 'selected' : ''}>${type}</option>`).join('')}
    </select>
  </label>`
}

function noResults() {
  const filtered = Boolean(filter)
  return `<div class="empty">
    ${icon(filtered ? 'ListFilter' : 'Dumbbell', 26)}
    <h3>${filtered ? `No ${filter.toLowerCase()} workouts` : 'No workouts yet'}</h3>
    <button class="text-action" data-action="${filtered ? 'clear-filter' : 'log'}">
      ${filtered ? 'Clear filter' : `${icon('Plus', 16)} Log workout`}
    </button>
  </div>`
}

function evenings(){
  return eveningWeek(week, workouts, data.prefs.checks || {}, nights)
}

function toggleTask(key){
  try {
    const checks = {...data.prefs.checks}
    if(checks[key]) delete checks[key]
    else checks[key] = true
    data.prefs.checks=checks
    persist()
    render()
    main.querySelector(`[data-task="${key}"]`)?.focus({preventScroll:true})
  } catch {
    toast.textContent = 'Couldn’t save this check. Check browser storage.'
    toast.classList.add('visible')
    setTimeout(()=>toast.classList.remove('visible'),3000)
  }
}

function eveningSummary(){
  const nights = evenings()
  const night = nights.find(n=>n.date === (selectedDay || today))
  const label = !night ? 'Evening schedule' : night.date === today ? 'Tonight' : formatDate(night.date,{weekday:'long'})
  const progress = nights.filter(n=>n.done).length
  return `<button class="evening-summary" data-action="schedule">
    ${icon('CalendarDays',22)}
    <span><strong>${label}${night?.purpose?' · '+html(night.purpose):''}</strong>
    <small>${night ? night.tasks.map(t=>html(t.title)).join(' → ') || 'Free evening' : 'Weekly plan'}</small></span>
    <b>${progress}/7</b>${icon('ChevronRight',17)}
  </button>`
}

function eveningCard({date,purpose,time,tasks,done}){
  const weekday = formatDate(date,{weekday:'long'})
  const current = date === today
  return `<article class="evening ${current?'current':''}" id="night-${date}">
    <header><div><h2>${weekday} ${current?'<em>Today</em>':''}</h2>
      <p>${html([purpose,time].filter(Boolean).join(" · ") || "Add activities")}</p></div>
      <span>${done?icon('Check',16):''}${formatDate(date)} <button class="edit-link" data-action="edit-night" data-date="${date}" aria-label="Edit ${weekday}">${icon("Pencil",16)}</button></span></header>
    ${tasks.map(({title,detail,done,linked,key,plan},i)=>{
      const routine = plan && plans[plan]
      const extra = linked ? `Logged ${formatDate(linked.date)} · ${linked.minutes} min` : detail
      return `<div class="task">
        <button data-action="task" data-task="${key}" aria-pressed="${done}"
          aria-label="${weekday}, ${html(title)}" ${date>today || linked?'disabled':''}>
          <span class="box">${done?icon('Check',15):''}</span>
          <span>${html(title)}${extra?`<small>${html(extra)}</small>`:''}</span>
        </button>
        ${routine ? linked ? `<button class="routine-link" data-action="detail" data-id="${html(linked.id)}">View log</button>` :
          `<button class="routine-link" data-action="routine" data-day="${plan}">${labelFor(plan)} plan ${icon('ChevronRight',14)}</button>` : ''}
      </div>`
    }).join('')}
  </article>`
}

function schedulePage(){
  const nights = evenings()
  const completed = nights.filter(n=>n.done).length
  return `<div class="page-title"><h1>Schedule</h1>
    <div class="week-change">
      <button class="icon-btn" data-action="earlier" aria-label="Previous week">${icon('ChevronLeft',18)}</button>
      <span>${range(week)}</span>
      <button class="icon-btn" data-action="later" aria-label="Next week">${icon('ChevronRight',18)}</button>
    </div></div>
    <section class="evening-progress">
      <div><h2>Evenings</h2><span>${nights.every(n=>n.time===nights[0].time)?html(nights[0].time):"Custom hours"}</span>
      ${week.includes(today)?'':'<button class="text-action" data-action="this-week">This week</button>'}</div>
      <strong>${completed} / 7 complete</strong>
      <div class="night-meter">${nights.map(n=>`<span class="${n.done?'complete':''}"></span>`).join('')}</div>
    </section>
    <p class="hint">Tap a pencil to edit a day. Logging a routine checks off its workout automatically.</p>
    <div class="evenings">${nights.map(eveningCard).join('')}</div>`
}

function overview(matches) {
  const isCurrent = week.includes(today)
  const visible = matches.filter(w => selectedDay ? w.date === selectedDay : week.includes(w.date))
  return `<div class="page-title">
    <h1>${isCurrent ? 'This week' : week.includes(shiftDay(today, -7)) ? 'Last week' : 'Overview'}</h1>
    <div class="week-change">
      <button class="icon-btn" data-action="previous" aria-label="Previous week">${icon('ChevronLeft', 18)}</button>
      <span>${range(week)}</span>
      <button class="icon-btn" data-action="next" aria-label="Next week" ${isCurrent ? 'disabled' : ''}>${icon('ChevronRight', 18)}</button>
    </div>
  </div>
  ${renderGoal()}
  ${calendar()}
  ${eveningSummary()}
  <div class="log-title"><h2>Workout plan</h2>${days.length?'':'<button class="text-action" data-action="tool-data">Import or restore</button>'}</div>
  ${days.length?planLinks(week):'<button class="text-action" data-action="plan">Create a routine</button>'}
  <section aria-labelledby="log-heading">
    <div class="log-title">
      <h2 id="log-heading">${selectedDay ? formatDate(selectedDay, {weekday:'long'}) : 'Workout log'}</h2>
      ${selectedDay ? `<button class="show-week" data-action="all-days">Full week ${icon('X', 13)}</button>` : ''}
      ${filterButton()}
    </div>
    <div class="rows">${visible.map(workoutRow).join('') || noResults()}</div>
  </section>`
}

function monthlyView() {
  const anchor = (report.anchor || today).slice(0,7)+'-01'
  const {months,start,end,tracked,hits,best} = historyStats(workouts,anchor,today,goal)
  const year = anchor.slice(0,4)
  const peak = Math.max(1,...months)
  const selected = Number(anchor.slice(5,7))-1
  const label = key => formatDate(key,{month:'short',day:'numeric',year:'numeric'})
  const bars = months.map((count,i)=>{
    const date = `${year}-${String(i+1).padStart(2,'0')}-01`
    const height = Math.round(count/peak*96)
    const future = date>today
    return `<button data-action="pick-month" data-date="${date}" aria-pressed="${selected===i}"
      aria-label="${formatDate(date,{month:'long',year:'numeric'})}, ${future?'upcoming':count+' workouts'}" ${future?'disabled':''}>
      <b>${future?'–':count}</b>
      <svg viewBox="0 0 16 96" preserveAspectRatio="none" aria-hidden="true">
        <rect width="16" height="${height}" y="${96-height}" rx="3" />
      </svg><span>${formatDate(date,{month:'short'})}</span></button>`
  }).join('')
  return `<section class="insights" aria-label="Monthly history">
    <div class="month-nav">
      <button class="icon-btn" data-action="pick-month" data-date="${shiftDay(anchor,-1)}" aria-label="Previous month">${icon('ChevronLeft',18)}</button>
      <h2 aria-live="polite">${formatDate(anchor,{month:'long',year:'numeric'})}</h2>
      <button class="icon-btn" data-action="pick-month" data-date="${shiftDay(anchor,31)}" aria-label="Next month" ${anchor.slice(0,7)>=today.slice(0,7)?'disabled':''}>${icon('ChevronRight',18)}</button>
    </div>
    <div class="trend">
      <h3>Workouts by month <span>${months.reduce((a,b)=>a+b,0)} in ${year}</span></h3>
      <div class="bars">${bars}</div>
    </div>
    <div class="trend">
      <h3>Last 52 full weeks <button data-action="goal">${goal?goal+' workouts / week':'Set weekly goal'} ${icon('Pencil',13)}</button></h3>
      ${goal?`<div class="score">
        <div><strong>${hits}<small> / 52</small></strong>Goal weeks</div>
        <div><strong>${Math.round(hits/52*100)}%</strong>Consistency</div>
        <div><strong>${best}<small> wk</small></strong>Best streak</div>
      </div>
      ${tracked&&tracked<52?`<p>Since your first log · ${hits} of ${tracked} full weeks (${Math.round(100*hits/tracked)}%)</p>`:''}
      <p>${label(start)} – ${label(end)} · Current goal applied to all weeks.</p>`:'<p>Set your target to see consistency and your longest streak.</p>'}
    </div>
    <h3>${formatDate(anchor,{month:'long'})} log</h3>
    ${filter||report.query?'<p>Filters only affect the log. Charts include all workouts.</p>':''}
  </section>`
}

function historyPage(matches) {
  const {start,end}=reportRange()
  const q=report.query.toLowerCase().trim()
  matches=matches.filter(w=>(!start||w.date>=start)&&(!end||w.date<=end)&&(!q||[w.title,w.notes,w.type].join(' ').toLowerCase().includes(q)))
  const summary=reportControls(matches)
  const byWeek = new Map()
  for (const workout of matches.slice(0,report.limit)) {
    const monday = weekDays(workout.date)[0]
    if (!byWeek.has(monday)) byWeek.set(monday, [])
    byWeek.get(monday).push(workout)
  }
  return `<div class="page-title"><h1>History</h1>${filterButton()}</div>
    ${report.period==='month'?monthlyView():''}
    ${summary}
    ${Array.from(byWeek, ([start, items]) => `<section class="past-week">
      <button class="history-week" data-action="open-week" data-date="${start}">
        ${icon('CalendarDays', 18)} ${range(weekDays(start))} ${icon('ChevronRight', 16)}
      </button>
      <div class="rows">${items.map(workoutRow).join('')}</div>
    </section>`).join('') || '<p class="empty">No matching workouts</p>'}
    ${matches.length>report.limit?'<button class="secondary finish" data-action="more-results">Show more</button>':''}`
}

function render() {
  loadWeek()
  const matches = workouts.filter(w => !filter || w.type === filter)
  document.querySelectorAll('nav button:not(.add-btn)').forEach(button => {
    if (button.dataset.action === view) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  })
  reminder()
  main.innerHTML = {plan:trainingPage, overview, history:historyPage, schedule:schedulePage}[view](matches)
  tick()
}

function openSheet(title, content, modal = sheet) {
  clearTimeout(timer)
  toast.classList.remove('visible')
  modal.innerHTML = `<div class="sheet-inner">
    <div class="sheet-head"><h2 id="${modal.id}-title">${title}</h2>
      <button class="icon-btn" aria-label="Close" data-action="close">${icon('X', 20)}</button>
    </div>
    ${content}
    <p class="error" role="alert"></p>
  </div>`
  modal.showModal()
  modal.scrollTop = 0
}

function options(list,selected){
  return list.map(([key,value])=>`<option value="${html(key)}" ${key===selected?'selected':''}>${html(value)}</option>`).join('')
}

function itemEditor(night, value){
  const [name,sets,reps,muscle,id,weight]=night
    ? [value?.title || '',0,'','',value?.id || newKey()]
    : value || ['',1,'','',newKey()]
  return `<fieldset class="planner-row" data-key="${id}">
    <div class="row-tools">
      <strong>${night?'Activity':'Exercise'}</strong>
      <button type="button" data-action="move-up" aria-label="Move up">${icon('ChevronDown',17)}</button>
      <button type="button" data-action="move-down" aria-label="Move down">${icon('ChevronDown',17)}</button>
      <button type="button" data-action="remove-row" aria-label="Remove item">${icon('Trash2',16)}</button>
    </div>
    <input aria-label="${night?'Activity':'Exercise'} name" name="item" placeholder="${night?'Activity':'Exercise'} name" maxlength="100" value="${html(name)}" required pattern=".*\\S.*">
    ${night?`<label>Details<input name="detail" maxlength="200" value="${html(value?.detail||'')}" placeholder="Duration or notes"></label>
      <label>Linked workout<select name="linked">${options([['','None'],...days.map(key=>[key,config[key].name])],value?.plan)}</select></label>`:
    `<div class="prescription"><label>Sets<input type="number" name="sets" min="1" max="99" required value="${sets}"></label>
      <label>Reps or time<input name="reps" value="${html(reps)}" required maxlength="40" pattern=".*\\S.*"></label></div>
      <label>Weight<input name="weight" maxlength="40" value="${html(weight || '')}" placeholder="Optional"></label>
      <label>Muscle group<input name="muscle" maxlength="60" value="${html(muscle)}" placeholder="Optional"></label>`}
  </fieldset>`
}

function editPlanner(key){
  const night=key.startsWith('night')
  const adding=key==='new'
  const item=config[key] || {name:'',type:'Strength',rows:[null]}
  const rows=night?item.items:item.rows
  const weekday=night?formatDate(week[+key.slice(5)],{weekday:'long'}):''
  const recurring=week.includes(today) && !(key in (readConfig().once?.[week[0]] || {}))
  openSheet(night?`Edit ${weekday}`:adding?'New routine':'Edit routine',`
    <form id="planner" data-key="${adding?newKey():key}" data-week="${week[0]}">
      <label>Apply changes<select name="scope">
        <option value="once">Only ${range(week)}</option>
        <option value="recurring" ${recurring?'selected':''}>${range(week)} and following weeks</option>
      </select></label>
      ${night?`<label>Evening goal<input name="title" required maxlength="70" value="${html(item.purpose)}"></label>
        <label>Time<input name="time" maxlength="50" placeholder="Any time" value="${html(item.time)}"></label>`:
        `<label>Routine name<input name="title" required maxlength="60" placeholder="Upper body" value="${html(item.name)}"></label>
        <label>Workout type<select name="category">${options(Object.keys(types).map(t=>[t,t]),item.type)}</select></label>
        <p>Use “ OR ” between exercise names to offer a choice during the workout. Choose a day in Schedule to link a routine.</p>`}
      <div class="planner-rows">${rows.map(row=>itemEditor(night,row)).join('')}</div>
      <button type="button" class="secondary" data-action="add-row">${icon('Plus',17)} Add ${night?'activity':'exercise'}</button>
      ${!night && !adding?`<button type="button" class="delete" data-action="remove-plan">Remove routine</button>`:''}
      <div class="editor-footer"><button class="secondary" type="button" data-action="close">Cancel</button>
        <button class="primary" type="submit">Save changes</button></div>
    </form>`)
}

function modifyRows(action,button){
  const list=sheet.querySelector('.planner-rows')
  const row=button.closest('.planner-row')
  if(action==='add-row'){
    list.insertAdjacentHTML('beforeend',itemEditor(button.form.dataset.key.startsWith('night')))
    list.lastElementChild.querySelector('input').focus()
  }else if(action==='remove-row')row.remove()
  else if(action==='move-up')row.previousElementSibling?.before(row)
  else row.nextElementSibling?.after(row)
  if(row?.isConnected)row.scrollIntoView({block:'nearest'})
}

function removePlan(){
  const form=sheet.querySelector('#planner')
  const once=form.elements.scope.value==='once'
  openSheet('Remove routine?',`<p>Remove ${labelFor(form.dataset.key)} ${once?'for this week':'from this week onward'}? Your workout history stays intact. Linked activities will become manual checkboxes.</p>
    <div class="form-actions"><button data-action="close" class="secondary">Cancel</button>
    <button data-action="confirm-plan" class="danger">Remove</button></div>`,confirmation)
}

function savePlanner(form,remove=false){
  const {key,week:start}=form.dataset
  const night=key.startsWith('night')
  const field=name=>form.elements[name].value.trim()
  const name=field('title')
  const rows=[...form.querySelectorAll('.planner-row')]
  const changes={}
  function fail(message){
    const error=sheet.querySelector('.error')
    error.textContent=message
    error.scrollIntoView({block:'nearest'})
  }
  if(remove) changes[key]=null
  else if(!name)return fail('Enter a name before saving.')
  else if(night){
    const items=rows.map(row=>({
      title:row.querySelector('[name=item]').value.trim(),
      detail:row.querySelector('[name=detail]').value.trim(),
      plan:row.querySelector('[name=linked]').value,
      id:row.dataset.key
    }))
    changes[key]={purpose:name,time:field('time')||'Any time',items}
  }else{
    if(!rows.length)return fail('Add at least one exercise or remove this routine.')
    if(days.some(day=>day!==key && config[day].name.toLowerCase()===name.toLowerCase()))return fail('Choose a different routine name.')
    changes[key]={name,type:field('category'),rows:rows.map(row=>{
      const get=n=>row.querySelector(`[name=${n}]`).value.trim()
      return [get('item'),Number(get('sets')),get('reps'),get('muscle'),row.dataset.key,get('weight')]
    })}
  }
  saveChanges(()=>{
    const revisions=readConfig()
    applyChange(revisions,start,field('scope'),changes)
    data.prefs.config=revisions
    if(!night && !remove) {
      chosen=key
      if(start===weekDays(today)[0]){
        const active=session.drafts[key]
        if(active){
          const valid=new Set(changes[key].rows.flatMap(([,n,,,id])=>Array.from({length:n},(_,s)=>id+'-'+s)))
          active.sets=active.sets.filter(set=>valid.has(set))
          delete active.options
        }
        persistTraining()
      }
    }
  },remove?'Routine removed':night?'Schedule saved':'Routine saved')
}

function showWorkout(record) {
  const now = new Date()
  const when = selectedDay || (view === 'history' || view === 'schedule' || view === 'plan' || week.includes(today) ? today : week[6])
  const entry = record || {
    date: when, type: 'Strength', title: '', minutes: '', notes: '',
    time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  }
  openSheet(record?.id ? 'Edit workout' : 'Log workout', `
    <form data-plan="${html(entry.plan || '')}" id="workout" data-id="${html(record?.id || '')}">
      ${entry.plan && !record.id ? `<p>${draft().sets.length ? draft().sets.length + " of " + totalSets(chosen) + " sets checked" : "Logging the full routine"}. Review the duration and notes before saving.</p>` : ""}
      <fieldset>
        <legend>Workout type</legend>
        <div class="type-picker">
          ${Object.entries(types).map(([type, shape]) =>
            `<label class="${type}"><input type="radio" name="type" value="${type}" ${entry.type === type ? 'checked' : ''}>
              ${icon(shape, 21)} ${type}
            </label>`
          ).join('')}
        </div>
      </fieldset>
      <label>Workout name <small>Optional</small>
        <input name="title" maxlength="60" autocomplete="off" placeholder="${entry.type} workout" value="${html(entry.title)}">
      </label>
      <div class="date-time">
        <label>Date<input name="date" type="date" min="1900-01-01" max="${today}" value="${entry.date}" required></label>
        <label>Time<input name="time" type="time" value="${entry.time}" required></label>
      </div>
      <label>Duration
        <span class="input-with-unit">
          <input type="number" min="1" max="1440" name="minutes" inputmode="numeric" value="${entry.minutes}" required>
          <span>minutes</span>
        </span>
      </label>
      <label>Notes <small>Optional</small>
        <textarea name="notes" rows="2" maxlength="12000" placeholder="Exercises, sets, how you felt…">${html(entry.notes)}</textarea>
      </label>
      <div class="form-actions">
        ${record?.id ? `<button type="button" class="delete" aria-label="Delete workout" data-action="delete" data-id="${html(entry.id)}">${icon('Trash2', 20)}</button>` : ''}
        <button class="primary" type="submit">${icon('Check')} ${record ? 'Save changes' : 'Save workout'}</button>
      </div>
    </form>`)
}

function settings(editGoal = false) {
  openSheet(editGoal ? 'Weekly goal' : 'Settings', `
    <form id="settings">
      <div class="stepper">
        <span><strong>${editGoal ? 'Workouts per week' : 'Weekly goal'}</strong>
          <small>${editGoal ? 'Count each session toward your goal.' : 'Workouts per week'}</small>
        </span>
        <button class="icon-btn" type="button" data-action="less" aria-label="Decrease goal">${icon('Minus', 17)}</button>
        <output name="goal">${goal}</output>
        <button class="icon-btn" type="button" data-action="more" aria-label="Increase goal">${icon('Plus', 17)}</button>
      </div>
      ${editGoal?'':`<button type="button" class="secondary" data-action="tool-data">Data &amp; Backups</button>
        <button type="button" class="secondary" data-action="tool-security">Security &amp; app lock</button>
        ${vault.info().locked?'<button type="button" class="text-action" data-action="tool-lock">Lock now</button>':''}
        <p>Tempo 1.1.0 · <span id="update-state">${updateState}</span></p>
        <button class="text-action" type="button" data-action="tool-update">Check for updates</button>`}
      <button class="primary" type="submit">${icon('Check')} ${editGoal ? 'Save goal' : 'Save settings'}</button>
    </form>`)
  updateGoal(0)
}

function updateGoal(delta) {
  const field = sheet.querySelector('output')
  const next = Number(field.value) + delta
  field.value = next
  sheet.querySelector('[data-action="less"]').disabled = next <= 0
  sheet.querySelector('[data-action="more"]').disabled = next >= 14
}

function confirmDelete(record) {
  openSheet('Delete workout?', `
    <p>Remove “${html(record.title)}” from your log? This can’t be undone.</p>
    <div class="form-actions">
      <button class="secondary" data-action="close">Cancel</button>
      <button class="danger" data-action="confirm-delete" data-id="${html(record?.id || '')}">Delete workout</button>
    </div>`, confirmation)
}

function problem() {
  const modal = confirmation.open ? confirmation : sheet
  if (modal.open) {
    modal.querySelector('.error').textContent = 'Couldn’t save changes. Check available storage and try again.'
  } else {
    main.innerHTML = `<div class="empty"><h2>Couldn’t load your workout log</h2>
      <p>Check that browser storage is available, then reload Tempo.</p></div>`
  }
}

async function saveChanges(change, message, safety=true) {
  if(busy)return
  try {
    batch=true
    change()
    batch=false
    if(!await persist(safety))return
    readData()
  } catch {
    batch=false
    problem()
    return
  }
  confirmation.close()
  sheet.close()
  render()
  toast.textContent = message
  toast.classList.add('visible')
  timer = setTimeout(() => toast.classList.remove('visible'), 2400)
}

sheet.addEventListener('submit', event => {
  event.preventDefault()
  if(busy)return
  const form = event.target
  if(form.id==='tools')return submitTools(form,event.submitter)
  if (form.id === 'planner') return savePlanner(form)
  if (form.id === 'settings') {
    saveChanges(() => data.prefs.goal = Number(form.elements.goal.value), 'Weekly goal saved')
    return
  }
  const fields = Object.fromEntries(new FormData(form))
  const id = form.dataset.id
  const entry = {
    id: id || crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
    date: fields.date, time: fields.time, type: fields.type,
    title: fields.title.trim() || `${fields.type} workout`,
    minutes: Number(fields.minutes), notes: fields.notes.trim(),
  }
  const plan = form.dataset.plan
  if (id && plan) {
    entry.plan = plan
    entry.training = workouts.find(w=>w.id===id)?.training
  } else if (days.includes(plan)) {
    entry.plan = plan
    entry.training = {...draft(), prescription:plans[plan]}
    if (!entry.training?.sets.length) {
      entry.training = {...entry.training, sets:plans[plan].flatMap(([,n,,,key])=>Array.from({length:n},(_,j)=>key+'-'+j))}
    }
  }
  if(!id && data.records.some(w=>w.date===entry.date && w.time===entry.time && w.title===entry.title && w.type===entry.type)){
    sheet.querySelector('.error').textContent='This workout already exists. Change the time or edit the original.'
    return
  }
  saveChanges(() => {
    const index=data.records.findIndex(w=>w.id===entry.id)
    if(index===-1)data.records.push(entry)
    else data.records[index]=entry
    if(plan && !id){
      delete session.drafts[plan]
      session.end=null
      persistTraining()
    }
    week = weekDays(entry.date)
    if (selectedDay) selectedDay = entry.date
    if (filter !== entry.type) filter = ''
    if (!id) { view = 'overview'; window.scrollTo(0,0) }
  }, id ? 'Workout updated' : 'Workout logged', Boolean(id))
})

function changeWeek(date) {
  week = weekDays(date)
  selectedDay = null
  filter = ''
  view = 'overview'
}

document.addEventListener('change', event => {
  if(busy || !data)return
  if(event.target.dataset.report){
    report[event.target.dataset.report]=event.target.value
    report.limit=80
    render()
    return
  }
  if(event.target.dataset.option){(draft().options ||= {})[event.target.dataset.option]=event.target.value; persistTraining()}
  if (event.target.name === 'type') {
    sheet.querySelector('[name="title"]').placeholder = `${event.target.value} workout`
  }
  if (event.target.id === 'filter') {
    filter = event.target.value
    render()
    document.querySelector('#filter').focus({ preventScroll: true })
  }
})

document.addEventListener('click', event => {
  if (busy || !data || locking) return
  if (event.target instanceof HTMLDialogElement) return event.target.close()
  const button = event.target.closest('[data-action]')
  if (!button) return
  const { action, date, id } = button.dataset
  const record = id && workouts.find(w => w.id === id)
  if (action.startsWith('tool-')) return toolsAction(action.slice(5))
  switch (action) {
    case 'new-plan': return editPlanner('new')
    case 'edit-plan': return editPlanner(chosen)
    case 'edit-night': return editPlanner('night'+week.indexOf(date))
    case 'move-up':
    case 'move-down':
    case 'remove-row':
    case 'add-row': return modifyRows(action,button)
    case 'remove-plan': return removePlan()
    case 'confirm-plan': return savePlanner(sheet.querySelector('#planner'),true)
    case 'pick-month': report.anchor=date.slice(0,7)===today.slice(0,7)?today:date.slice(0,7)+'-01'; report.limit=80; break
    case 'more-results': report.limit+=80; break
    case 'task': return toggleTask(button.dataset.task)
    case 'schedule': {
      const target = view === 'overview' ? selectedDay || today : today
      if(view !== 'overview' && view !== 'plan') week = weekDays(today)
      view='schedule'
      selectedDay=null
      render()
      window.scrollTo(0,0)
      if(!button.closest('nav')) document.getElementById('night-'+target)?.scrollIntoView({block:'center'})
      return
    }
    case 'this-week': week = weekDays(today); break
    case 'earlier': week = weekDays(shiftDay(week[0],-7)); break
    case 'later': week = weekDays(shiftDay(week[0],7)); break
    case 'routine':
      if (!week.includes(today)) { view='plan'; chosen=button.dataset.day; window.scrollTo(0,0); break }
      chosen=button.dataset.day
      persistTraining()
    case 'plan':
      if (action==='plan' && view!=='schedule') week=weekDays(today)
      view='plan'
      selectedDay=null
      filter=''
      window.scrollTo(0,0)
      break
    case 'set':
    case 'rest':
    case 'shorten':
    case 'extend': return trainingAction(action,button)
    case 'finish': return finishTraining()
    case 'home':
    case 'overview': changeWeek(today); break
    case 'history': view = 'history'; filter = ''; selectedDay = null; break
    case 'open-week': changeWeek(date); break
    case 'previous': changeWeek(shiftDay(week[0], -7)); break
    case 'next': changeWeek(shiftDay(week[0], 7)); break
    case 'day': selectedDay = selectedDay === date ? null : date; break
    case 'all-days': selectedDay = null; break
    case 'clear-filter': filter = ''; break
    case 'goal': return settings(true)
    case 'settings': return settings()
    case 'less': return updateGoal(-1)
    case 'more': return updateGoal(1)
    case 'log':
      return view==='plan' && chosen && week.includes(today) ? finishTraining() : showWorkout()
    case 'detail': return showWorkout(record)
    case 'close': return button.closest('dialog').close()
    case 'delete': return confirmDelete(record)
    case 'confirm-delete':
      return saveChanges(() => data.records=data.records.filter(w=>w.id!==id), 'Workout deleted',true)
  }
  render()
  if (['home', 'overview', 'history', 'open-week'].includes(action)) window.scrollTo(0, 0)
  if (['day', 'previous', 'next'].includes(action)) {
    const target = date ? `[data-date="${date}"]` : `[data-action="${action}"]`
    main.querySelector(target)?.focus({ preventScroll: true })
  }
})

function refresh() {
  if(!data || busy || locking)return
  const now = dateKey()
  if (now !== today) {
    if (week.includes(today)) {
      week = weekDays(now)
      selectedDay = null
    }
    today = now
  }
  try {
    readData()
    render()
  } catch {
    problem()
  }
}

document.querySelectorAll('[data-icon]').forEach(slot => {
  slot.innerHTML = icon(slot.dataset.icon)
})

const report={period:'month',anchor:today,until:today,query:'',limit:80}
function reportRange(){
  const a=report.anchor || today
  const bounds=weekDays(a)
  switch(report.period){
    case 'day': return {start:a,end:a}
    case 'week': return {start:bounds[0],end:bounds[6]}
    case 'month': return {start:a.slice(0,7)+'-01',end:a.slice(0,7)+'-31'}
    case 'year': return {start:a.slice(0,4)+'-01-01',end:a.slice(0,4)+'-12-31'}
    case 'custom': return {start:a,end:report.until}
    default:return {}
  }
}
function reportControls(items){
  const total=items.reduce((sum,w)=>sum+w.minutes,0)
  const count=new Set(items.map(w=>w.date)).size
  return `<section class="reports">
    <div class="pair"><input type="search" aria-label="Search history" placeholder="Search workouts and notes" data-report="query" value="${html(report.query)}">
    <select data-report="period" aria-label="Period">${options([['all','All time'],['day','Day'],['week','Week'],['month','Month'],['year','Year'],['custom','Custom']],report.period)}</select></div>
    ${report.period==='all'?'':`<div class="pair"><label>${report.period==='custom'?'From':'Date in period'}<input type="date" data-report="anchor" value="${html(report.anchor)}"></label>
    ${report.period==='custom'?`<label>Through<input type="date" data-report="until" value="${html(report.until)}"></label>`:''}</div>`}
    <p>${items.length} workouts · ${duration(total)} · ${count} active days</p></section>`
}

let busy=false, pending, transfer, registration, updateState='Checking offline files…'
const gate=document.querySelector('#gate')
const statusLine=document.querySelector('#status')
let lastInput=Date.now()
const sizeLabel=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
function mirror(){
  const saved=vault.state()
  data={...saved,prefs:{...saved.prefs},records:[...saved.records]}
}
function saving(value){
  busy=value
  document.body.classList.toggle('saving',value)
  if(value)statusLine.textContent='Saving…'
}
function failure(message){
  const target=confirmation.open?confirmation:sheet
  if(target.open)target.querySelector('.error').textContent=message
  statusLine.textContent=message
}
function clearAfterFailure(error){
  mirror()
  readData()
  render()
  failure(error.message?.startsWith('Another tab')?error.message:'Changes were not saved. Check available storage and close other tabs. Your previous data is intact.')
}
async function persist(safety=false){
  if(busy)return false
  saving(true)
  try{
    data.changes++
    await vault.commit(data,safety)
    mirror()
    reminder()
    return true
  }catch(error){
    clearAfterFailure(error)
    return false
  }finally{saving(false)}
}

function backupAge(){
  return Math.max(0,Math.floor((Date.now()-Date.parse(data.backup?.date || data.created))/86400000))
}
function reminder(){
  const interval=data.prefs.reminder ?? 7
  const due=interval>0 && backupAge()>=interval
  statusLine.innerHTML=due?'<button class="text-action" data-action="tool-data">Backup due · Open Data &amp; Backups</button>':''
  return !interval?'Disabled':due?'Due now':`Due in ${interval-backupAge()} days`
}
const toolButton=(action,label,kind='secondary')=>`<button type="button" class="${kind}" data-action="tool-${action}">${label}</button>`
const passwordField=(label,name='password',newPassword=false)=>`<label>${label}<input type="password" name="${name}" autocomplete="${newPassword?'new-password':'off'}" ${newPassword?'minlength="12"':''} required></label>`
const lostWarning='<p>Use at least 12 characters. Store the password separately. A lost password cannot be reset to recover encrypted data.</p>'
function toolsPage(title,mode,body,submit){
  openSheet(title,`<form id="tools" data-mode="${mode}" autocomplete="off">${body}
    ${submit?`<button class="primary" type="submit">${submit}</button>`:''}
    ${mode==='data'?'':toolButton('data','Back to Data & Backups','text-action')}</form>`)
}
function backupPanel(){
  const {size,previous,dbVersion}=vault.info()
  const {backup,changes,records,prefs}=data
  const days=prefs.reminder ?? 7
  const standard=[1,7,14,30,0].includes(days)
  const status=reminder()
  toolsPage('Data & Backups','data',`
    <section class="data-card">
      <strong>${records.length} workouts · ${sizeLabel(size)} encrypted</strong>
      <p>Database v${dbVersion} · ${changes} changes since ${backup?'backup':'setup'}</p>
      <p>${backup?`Last generated ${new Date(backup.date).toLocaleString()} (${backupAge()} days ago)<br>${backup.count} workouts · ${sizeLabel(backup.size)}`:'No backup generated yet'}</p>
      <p id="quota">Checking storage…</p>
    </section>
    ${toolButton('backup','Create encrypted backup','primary')}
    ${toolButton('restore','Restore from backup')}
    <p>Keep an encrypted copy off this device. A generated file is not proof that it was saved.</p>
    <div class="pair">${toolButton('csv','Export to CSV')}${toolButton('json','Export to JSON')}</div>
    ${toolButton('import','Import data')}
    ${previous?toolButton('undo','Review safety snapshot'):''}
    <label>Backup reminders · ${status}
      <select name="interval">${options([['1','Daily'],['7','Weekly'],['14','Every two weeks'],['30','Monthly (30 days)'],['custom','Custom interval'],['0','Disabled']],standard?String(days):'custom')}</select></label>
    <label id="custom-days" ${standard?'hidden':''}>Days<input type="number" min="1" max="36500" value="${days||7}" name="days"></label>
    <p>Reminders appear inside the app. No background uploads.</p>`, 'Save reminders')
  const quota=sheet.querySelector('#quota')
  Promise.all([navigator.storage?.estimate?.(),navigator.storage?.persisted?.()]).then(([estimate,kept])=>{
    quota.textContent=`${kept?'Persistent storage granted':'Best-effort storage'}${estimate?.quota?` · Origin uses ${sizeLabel(estimate.usage)} of ${sizeLabel(estimate.quota)}`:''}`
  }).catch(()=>{quota.textContent='Storage estimate unavailable'})
}
function security(){
  const locked=vault.info().locked
  toolsPage('Security & app lock','security',`
    <p>${locked?'Password encryption is active. Enter your current password to change settings.':'Automatic encryption stores the key in this browser. Anyone using this browser profile can open the app. Set a password for stronger protection.'}</p>
    ${locked?passwordField('Current password','current'):''}
    <label>Lock after inactivity<select name="idle">${options([1,5,15,30,60,120].map(n=>[n,n+' minutes']),data.prefs.lockMinutes||5)}</select></label>
    ${passwordField('New password','password',true).replace(' required',locked?'':' required')}
    ${passwordField('Repeat new password','again',true).replace(' required',locked?'':' required')}
    ${lostWarning}
    ${locked?'<p>Leave both new fields empty to change only the timer.</p><label><input type="checkbox" name="disable"> Remove password and use browser key</label>':''}
    `,locked?'Save security settings':'Enable password lock')
}

function saveFile(file){
  const link=document.createElement('a')
  const address=URL.createObjectURL(file)
  link.href=address
  link.download=file.name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(address),30000)
}
function fileFor(contents,extension){
  return new File([contents],`archive-${new Date().toISOString().replace(/[:.]/g,'-')}.${extension}`,{type:extension==='csv'?'text/csv':'application/octet-stream'})
}
function snapshot(){
  return {...data,exported:new Date().toISOString(),databaseVersion:vault.info().dbVersion}
}
function csv(){
  const fields=['id','date','time','type','title','minutes','notes']
  const quote=v=>{
    const s=String(v)
    return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  }
  return [fields.join(','),...data.records.map(w=>fields.map(f=>quote(w[f])).join(','))].join('\r\n')
}
function preview(incoming,kind,fileSize){
  const matched=new Set(data.records.map(w=>w.id))
  const added=incoming.records.filter(w=>!matched.has(w.id)).length
  const time=kind==='undo'?null:incoming.exported || incoming.created
  const revision=vault.info().revision
  pending={incoming,revision,kind,fileSize}
  toolsPage(kind==='undo'?'Safety snapshot':'Review import','review',`
    <p>${time?html(new Date(time).toLocaleString()):'Previous database'} · ${incoming.records.length} workouts · ${Object.keys(incoming.prefs.checks||{}).length} activity checks</p>
    <p>Merge adds ${added} workouts and missing settings. Existing IDs and local settings win conflicts. Replace restores the file’s data and preferences. This device keeps its own encryption key and lock.</p>
    <label>Method<select name="method"><option value="merge">Merge</option><option value="replace">Replace</option></select></label>
    <label><input name="confirm" type="checkbox"> I confirm replacement of all current records if I select Replace.</label>
    <p>The current database becomes the latest safety snapshot, replacing any earlier safety copy. Keep a separate encrypted backup.</p>`, 'Apply and verify')
}

async function toolsAction(action){
  if(busy)return
  if(action==='download')return saveFile(transfer)
  if(action==='share'){
    try{await navigator.share({files:[transfer]})}catch{failure('Share canceled or unavailable. Use Download instead.')}
    return
  }
  pending=transfer=null
  if(action==='lock')return lockNow()
  if(action==='update'){
    const label=document.querySelector('#update-state')
    try{
      await registration.update()
      label.textContent=registration.waiting?'Update ready. Close all tabs and reopen.':registration.installing?'Caching update…':'Current version checked'
    }catch{label.textContent='Cannot check while offline'}
    return
  }
  if(action==='data'){
    navigator.storage?.persist?.().catch(()=>{})
    return backupPanel()
  }
  if(action==='security')return security()
  if(action==='backup')return toolsPage('Encrypted backup',action,`${passwordField('Backup password','password',true)}${passwordField('Repeat password','again',true)}${lostWarning}`,'Encrypt and download')
  if(action==='restore'||action==='import')return toolsPage(action==='restore'?'Restore from backup':'Import data',action,`
    <label>${action==='restore'?'Encrypted archive':'Tempo JSON export'}<input type="file" name="file" required></label>
    ${action==='restore'?passwordField('Backup password'):'<p>Select a full JSON export. CSV is for reporting only.</p>'}`,'Validate and review')
  if(action==='undo'){
    try{preview(await vault.safety(),action)}catch{failure('Safety snapshot unavailable.')}
    return
  }
  if(['csv','json'].includes(action))toolsPage('Readable export',action,`<p>This ${action.toUpperCase()} file contains readable, sensitive ${action==='csv'?'workout records':'records and settings'}. Anyone with the file can read it. Keep it private.</p>`,'Download readable file')
}

async function submitTools(form){
  if(busy)return
  const mode=form.dataset.mode
  const values=new FormData(form)
  const get=k=>values.get(k)
  const password=get('password')
  const info=vault.info()
  const next={...data,prefs:{...data.prefs},changes:data.changes+1}
  const fail=msg=>{sheet.querySelector('.error').textContent=msg}
  if(['csv','json'].includes(mode)){
    saveFile(fileFor(mode==='csv'?csv():JSON.stringify(snapshot()),mode))
    return backupPanel()
  }
  if(get('again')!==null && get('again')!==password)return fail('Passwords do not match.')
  saving(true)
  try{
    if(mode==='backup'){
      const snap=snapshot()
      transfer=fileFor(await vault.protect(snap,password),'tempo')
      await vault.commit({...data,backup:{date:snap.exported,count:data.records.length,size:transfer.size},changes:0})
      mirror()
      saveFile(transfer)
      return toolsPage('Backup generated','ready',`
        <p>${new Date(snap.exported).toLocaleString()} · ${sizeLabel(transfer.size)} · ${data.records.length} workouts</p>
        <p>Check your downloads. Generation does not confirm the file was saved.</p>
        ${toolButton('download','Download again')}
        ${navigator.canShare?.({files:[transfer]})?toolButton('share','Share encrypted file'):''}`)
    }
    if(mode==='restore'||mode==='import'){
      const file=JSON.parse(await get('file').text())
      const incoming=mode==='restore'?await vault.recover(file,password):vault.checked(file)
      return preview(incoming,mode,get("file").size)
    }
    if(mode==='review'){
      if(!pending || info.revision!==pending.revision)return fail('Data changed. Select the file again.')
      const replace=get('method')==='replace'
      if(replace && !get('confirm'))return fail('Confirm replacement before continuing.')
      const result=replace?structuredClone(pending.incoming):vault.merge(data,pending.incoming)
      if(replace && pending.kind==='restore' && Number.isFinite(Date.parse(result.exported))){
        result.backup={date:result.exported,size:pending.fileSize,count:result.records.length}
        result.changes=0
      }
      result.changes++
      if(info.locked)result.prefs.lockMinutes=data.prefs.lockMinutes || 5
      await vault.commit(result,true)
      pending=null
      changeWeek(today)
    }else if(mode==='security'){
      if(info.locked)await vault.verifyPassword(get('current'))
      next.prefs.lockMinutes=Number(get('idle'))
      if(get('disable') || password)await vault.setKey(next,get('disable')?'':password)
      else await vault.commit(next)
      lastInput=Date.now()
    }else if(mode==='data'){
      next.prefs.reminder=Number(get('interval')==='custom'?get('days'):get('interval'))
      await vault.commit(next)
    }else return
    mirror()
    sheet.close()
    refreshAfterWrite()
    toast.textContent=mode==='review'?'Verified · '+data.records.length+' workouts':'Settings saved'
    toast.classList.add('visible')
    setTimeout(()=>toast.classList.remove('visible'),3000)
  }catch(error){
    if(mode==='restore'||mode==='import')fail('Incorrect password, damaged file or unsupported format. Nothing imported.')
    else if(mode==='security' && error.name==='OperationError')fail('Current password is incorrect.')
    else clearAfterFailure(error)
  }finally{
    saving(false)
    reminder()
    if(!sheet.open || !form.isConnected)form.reset()
  }
}
function refreshAfterWrite(){readData();render()}
let locking=false
function lockNow(){
  if(locking || !vault.info().locked)return
  locking=true
  document.body.classList.add('sealed')
  confirmation.close()
  sheet.close()
  gate.textContent='Locking…'
  const finish=()=>{
    if(busy)return setTimeout(finish,80)
    main.replaceChildren()
    sheet.replaceChildren()
    confirmation.replaceChildren()
    transfer=pending=data=session=null
    location.reload()
  }
  finish()
}
function checkLock(){
  if(data && vault.info().locked && Date.now()-lastInput>=(data.prefs.lockMinutes||5)*60000)lockNow()
}
for(const event of ['pointerdown','keydown','input','wheel','touchmove']){
  document.addEventListener(event,()=>{checkLock();lastInput=Date.now()},{capture:true,passive:true})
}
sheet.addEventListener('change',e=>{
  if(e.target.name==='interval')sheet.querySelector('#custom-days').hidden=e.target.value!=='custom'
})
sheet.addEventListener('close',()=>{if(!sheet.open){pending=transfer=null;sheet.replaceChildren()}})
confirmation.addEventListener('close',()=>confirmation.replaceChildren())
window.addEventListener('beforeunload',event=>{
  if(busy){event.preventDefault();event.returnValue=''}
})
setInterval(checkLock,1000)
setInterval(()=>{if(data && dateKey()!==today)refresh()},60000)
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){checkLock();if(!locking)refresh()}
})
window.addEventListener('pageshow',()=>checkLock())
function opened(){
  mirror()
  refreshAfterWrite()
  gate.replaceChildren()
  document.body.classList.remove('sealed')
  lastInput=Date.now()
  navigator.storage?.persist?.().catch(()=>{})
}
async function start(){
  try{
    if(!crypto.subtle || !window.isSecureContext)throw Error()
    if(await vault.connect())return opened()
    gate.innerHTML=`<form autocomplete="off"><h1>Tempo</h1><p>Unlock your local data</p>${passwordField('Password')}
      <button class="primary">Unlock</button><p role="alert"></p></form>`
    gate.querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      const form=e.target
      try{await vault.unlock(form.elements.password.value);opened()}
      catch{form.querySelector('[role=alert]').textContent='Incorrect password or unreadable database.'}
      finally{form.reset()}
    }
  }catch{
    gate.textContent='Cannot open secure storage. Use HTTPS or a local web server and allow browser storage. Existing data has not been reset.'
  }
}
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
    registration=reg
    function update(text){
      updateState=text
      const label=document.querySelector('#update-state')
      if(label)label.textContent=text
    }
    const watch=()=>reg.installing?.addEventListener('statechange',()=>{
      if(reg.waiting && reg.active)update('Update ready. Close all tabs to apply.')
    })
    reg.addEventListener('updatefound',watch)
    watch()
    navigator.serviceWorker.ready.then(()=>update(reg.waiting?'Update ready. Close all tabs to apply.':'Offline files ready'))
  }).catch(()=>{updateState='Offline cache unavailable'})
}else updateState='Offline cache unavailable'
start()
