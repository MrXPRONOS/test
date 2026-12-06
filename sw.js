const CACHE = 'gw-suivi-v8-20261206-permanent-push';
const SHELL = ['./', './index.html', './styles.css', './app.js', './config.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('gw-suivi-') && key !== CACHE).map(key => caches.delete(key)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put('./index.html', copy)); }
      return response;
    }).catch(async () => (await caches.match('./index.html')) || (await caches.match('./'))));
    return;
  }
  event.respondWith(fetch(request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(request, copy)); }
    return response;
  }).catch(() => caches.match(request)));
});

// Notifications du système : uniquement après autorisation explicite de chaque appareil.
self.addEventListener('push', event => {
 let payload={title:'GW Suivi — Nouvelle mission',body:'Ouvre l’application pour consulter les demandes.',url:'/#notifications'};
 try{if(event.data)payload={...payload,...event.data.json()};}catch{}
 const url=typeof payload.url==='string'&&payload.url.startsWith('/#')?payload.url:'/#notifications';
 event.waitUntil(self.registration.showNotification(String(payload.title||'GW Suivi').slice(0,150),{
  body:String(payload.body||'Une nouvelle demande').slice(0,400),
  icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',
  tag:'gw-'+String(payload.id||'notification').slice(0,100),renotify:false,
  requireInteraction:true,data:{url},
 }));
});
self.addEventListener('notificationclick', event => {
 event.notification.close();
 const route=event.notification.data?.url||'/#notifications';
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients => {
  for(const client of clients){if(new URL(client.url).origin===self.location.origin){client.focus();client.navigate(route).catch(()=>{});return;}}
  return self.clients.openWindow(route);
 }));
});