const version='1.1.0'
const scope=self.registration.scope
const prefix='tempo-shell:'+scope+'|'
const cacheName=prefix+version
const paths=['index.html','manifest.webmanifest','assets/icon-192.png','assets/icon-512.png','assets/gym.webp',
  'src/app.js','src/styles.css','src/icons.js','src/evenings.js','src/vault.js','src/workouts.js']
const shell=new Set(paths.map(file=>scope+file))

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName)
    await cache.addAll([...shell].map(url=>new Request(url,{cache:'reload',credentials:'omit',referrerPolicy:'no-referrer'})))
  })())
})

// Wait for the previous version's tabs to close. Only retire our own static files.
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith(prefix) && key!==cacheName)await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET')return
  const url=new URL(request.url)
  url.search=''
  url.hash=''
  const key=url.href===scope?scope+'index.html':url.href
  if(!shell.has(key))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    return await cache.match(key,{ignoreVary:true}) || fetch(key,{credentials:'omit',referrerPolicy:'no-referrer'})
  })())
})
