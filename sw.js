const VERSION='wedding-photobox-v2',PREFIX='wedding-photobox-',SHELL=["index.html", "common.css", "config.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "album.html"];
self.addEventListener('message',event=>{if(event.data==='wedding-cache-version')event.ports[0]?.postMessage(VERSION)});
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(VERSION);await c.addAll(SHELL.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==VERSION)await caches.delete(key);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{const req=event.request,u=new URL(req.url),scope=new URL(self.registration.scope);if(req.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
const path=u.pathname.slice(scope.pathname.length)||'index.html';if(!SHELL.includes(path))return;
event.respondWith((async()=>{try{const r=await fetch(req);if(r.status<500)return r}catch{}return await (await caches.open(VERSION)).match(new URL(path,scope))||Response.error()})())});
