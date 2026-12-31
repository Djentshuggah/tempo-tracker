import { validate, weekDays } from './workouts.js'
const enc = new TextEncoder()
const dec = new TextDecoder('utf-8',{fatal:true})
const random = n => crypto.getRandomValues(new Uint8Array(n))
const encode = bytes => {
  let raw=''
  for(let offset=0;offset<bytes.length;offset+=16384)raw+=String.fromCharCode(...bytes.subarray(offset,offset+16384))
  return btoa(raw)
}
function decode(value){
  const raw=atob(value)
  const bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  if(encode(bytes)!==value) throw Error('Invalid encoding')
  return bytes
}
const algorithm={name:'AES-GCM',length:256}
const actions=['encrypt','decrypt']
const rounds=600000
async function derive(password,salt){
  const input=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:rounds,salt},input,algorithm,false,actions)
}

async function seal(value,key,context){
  const iv=random(12)
  const bytes=enc.encode(JSON.stringify(value))
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},key,bytes)
  return {iv,cipher}
}
async function unseal(box,key,context){
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:box.iv,additionalData:enc.encode(context)},key,box.cipher)
  return JSON.parse(dec.decode(bytes))
}
const backupFormat='tempo-backup-v1'
async function protect(value,password){
  const salt=random(16)
  const box=await seal(value,await derive(password,salt),backupFormat)
  return JSON.stringify({format:backupFormat,iterations:rounds,salt:encode(salt),iv:encode(box.iv),data:encode(new Uint8Array(box.cipher))})
}
async function recover(file,password){
  if(file.format!==backupFormat || file.iterations!==rounds)throw Error('Unsupported file')
  const salt=decode(file.salt),iv=decode(file.iv)
  if(salt.length!==16 || iv.length!==12)throw Error('Invalid file')
  return checked(await unseal({iv,cipher:decode(file.data)},await derive(password,salt),backupFormat))
}
const fresh=()=>({format:'tempo-data',schema:1,created:new Date().toISOString(),records:[],prefs:{},changes:0,backup:null})
const validId=s=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s) && !(s in Object.prototype)
const text=s=>typeof s==='string'
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v)
const expect=ok=>{if(!ok)throw Error('Invalid data')}
function inspectKeys(obj){
  if(!obj || typeof obj!=='object')return
  for(const [name,v] of Object.entries(obj)){
    expect(!(name in Object.prototype))
    inspectKeys(v)
  }
}
function checked(value){
  expect(value.format==='tempo-data' && value.schema===1 && object(value.prefs))
  expect(text(value.created) && Number.isFinite(Date.parse(value.created)) && Number.isSafeInteger(value.changes) && value.changes>=0)
  if(value.exported!==undefined)expect(text(value.exported) && Number.isFinite(Date.parse(value.exported)))
  if(value.backup)expect(Number.isSafeInteger(value.backup.size) && Number.isSafeInteger(value.backup.count) && Number.isFinite(Date.parse(value.backup.date)))
  inspectKeys(value)
  validate(value.records)
  for(const row of value.records){
    expect(validId(row.id) && ['Strength','Running','Yoga','Cycling','Cardio','Other'].includes(row.type))
    expect(!row.plan || validId(row.plan))
    if(row.training)checkDraft(row.training)
  }
  const p=value.prefs
  expect(Object.keys(p).every(k=>['goal','reminder','lockMinutes','config','checks','session'].includes(k)))
  for(const k of ['goal','reminder','lockMinutes'])if(k in p)expect(Number.isInteger(p[k]) && p[k]>=0 && p[k]<=36500)
  if(p.lockMinutes!==undefined)expect([1,5,15,30,60,120].includes(p.lockMinutes))
  if(p.goal!==undefined)expect(p.goal<=14)
  if(p.checks){
    expect(object(p.checks))
    for(const [key,done] of Object.entries(p.checks)){
      expect(/^\d{4}-\d{2}-\d{2}\/[\w-]+$/.test(key) && done===true)
    }
  }
  if(p.session){
    const s=p.session
    expect(object(s.drafts) && Number.isInteger(s.duration) && s.duration>=1 && s.duration<=600)
    expect(!s.chosen || validId(s.chosen))
    expect(!s.end || Number.isSafeInteger(s.end))
    weekDays(s.date)
    for(const draft of Object.values(s.drafts))checkDraft(draft)
  }
  if(p.config)expect(object(p.config))
  for(const [scope,timeline] of Object.entries(p.config || {})){
    expect(['once','recurring'].includes(scope) && object(timeline))
    for(const [date,patch] of Object.entries(timeline)){
      expect(weekDays(date)[0]===date && object(patch))
      for(const [id,item] of Object.entries(patch)){
        expect(validId(id))
        if(id.startsWith('night')){
          expect(/^night[0-6]$/.test(id) && text(item.time) && text(item.purpose) && Array.isArray(item.items))
          for(const task of item.items)expect(validId(task.id) && text(task.title) && text(task.detail) && (!task.plan || validId(task.plan)))
        }else if(item!==null){
          expect(text(item.name) && ['Strength','Running','Yoga','Cycling','Cardio','Other'].includes(item.type) && Array.isArray(item.rows) && item.rows.length)
          for(const row of item.rows){
            expect(Array.isArray(row) && text(row[0]) && Number.isInteger(row[1]) && row[1]>0 && row[1]<=99 && text(row[2]) && text(row[3]) && validId(row[4]))
          }
        }
      }
    }
  }
  return value
}
function checkDraft(draft){
  expect(Array.isArray(draft.sets) && draft.sets.every(text))
  expect(!draft.options || (object(draft.options) && Object.values(draft.options).every(text)))
  expect(!draft.started || Number.isSafeInteger(draft.started))
}
function merge(base,incoming){
  const next=structuredClone(base)
  const ids=new Set(base.records.map(r=>r.id))
  for(const row of incoming.records)if(!ids.has(row.id))next.records.push(row)
  function fill(target,source){
    for(const [key,value] of Object.entries(source)){
      if(!Object.hasOwn(target,key)) target[key]=value
      else if(object(target[key]) && object(value) && key!=='session' && !('rows' in value || 'items' in value))fill(target[key],value)
    }
  }
  fill(next.prefs,incoming.prefs)
  return checked(next)
}

// One authenticated document per generation. Never expose plaintext index keys.
let db, current, key, header, revision, size=0, previous=false
const dbVersion=2
const idbRequest=req=>new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
async function connect(){
  const root=new URL('../',import.meta.url).pathname
  const req=indexedDB.open('tempo:'+root,dbVersion)
  req.onupgradeneeded=e=>{
    const d=req.result
    if(e.oldVersion<1)d.createObjectStore('vault')
    if(e.oldVersion<2)d.createObjectStore('safety')
  }
  db=await idbRequest(req)
  db.onversionchange=()=>{db.close(); location.reload()}
  const row=await read('vault')
  if(!row){
    if(await read('safety'))throw Error('Missing primary')
    revision=0
    await setKey(fresh(),'')
  }else if(row.deviceKey)await unlock('')
  return !!current
}
function read(store){
  return idbRequest(db.transaction(store).objectStore(store).get('state'))
}
async function unlock(password){
  const row=await read('vault')
  const candidate=row.deviceKey || await derive(password,row.salt)
  const data=checked(await unseal(row,candidate,'tempo-store-v1'))
  previous=Boolean(await read('safety'))
  key=candidate
  header=row.deviceKey ? {deviceKey:key} : {salt:row.salt}
  current=data
  revision=row.revision
  size=row.cipher.byteLength
}
async function safety(){
  const entry=await read('safety')
  return checked(await unseal(entry,key,'tempo-store-v1'))
}
async function setKey(data,password){
  const salt=password?random(16):null
  const nextKey=salt?await derive(password,salt):await crypto.subtle.generateKey(algorithm,false,actions)
  const meta=salt?{salt}:{deviceKey:nextKey}
  const safe=previous?await seal(await safety(),nextKey,'tempo-store-v1'):null
  await commit(data,false,nextKey,meta,safe)
}
async function commit(data,saveOld=false,nextKey=key,meta=header,rekeySafe=null){
  const expected=revision
  const encrypted=await seal(checked(data),nextKey,'tempo-store-v1')
  const row={...encrypted,...meta,revision:expected+1}
  // Verify the new authenticated payload before any destructive write.
  if(saveOld) checked(await unseal(row,nextKey,'tempo-store-v1'))
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(['vault','safety'],'readwrite')
    const table=tx.objectStore('vault')
    let reason
    tx.oncomplete=resolve
    tx.onabort=()=>reject(reason || tx.error || Error('Aborted'))
    const request=table.get('state')
    request.onsuccess=()=>{
      const old=request.result
      if((old?.revision || 0)!==expected){
        reason=Error('Another tab changed the database. Reload before editing.')
        return tx.abort()
      }
      if(rekeySafe)tx.objectStore('safety').put(rekeySafe,'state')
      if(saveOld && old)tx.objectStore('safety').put({iv:old.iv,cipher:old.cipher},'state')
      table.put(row,'state')
      const check=table.get('state')
      check.onsuccess=()=>{
        const actual=check.result, source=new Uint8Array(row.cipher)
        if(actual.revision!==row.revision ||
           !new Uint8Array(actual.iv).every((v,i)=>row.iv[i]===v) ||
           actual.cipher.byteLength!==row.cipher.byteLength ||
           !new Uint8Array(actual.cipher).every((v,i)=>source[i]===v))tx.abort()
      }
    }
  })
  key=nextKey
  header=meta
  previous ||= saveOld
  revision=row.revision
  current=data
  size=row.cipher.byteLength
}
function state(){return current}
export async function verifyPassword(password){
  const row=await read('vault')
  if(row.revision!==revision)throw Error('Another tab changed the database. Reload before editing.')
  await unseal(row,await derive(password,row.salt),'tempo-store-v1')
}
function info(){return {size,previous,locked:!!header?.salt,revision,dbVersion}}

export { connect, unlock, commit, setKey, safety, state, info, merge, protect, recover, checked, fresh }
