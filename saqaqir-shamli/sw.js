var VERSION=12;
var CACHE='saqaqir-shamli-v'+VERSION;
self.addEventListener('install',function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(['./index.html','./manifest.json','./icon-v8.svg'].map(function(u){
      return fetch(u,{cache:'reload'}).then(function(r){if(r.ok)return c.put(u,r)}).catch(function(){});
    }));
  }));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}));
  }).then(function(){return self.clients.claim()}).then(function(){
    return self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){
      cs.forEach(function(c){c.postMessage({type:'saqaqir-sw-version',version:VERSION})});
    });
  }));
});
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET')return;
  e.respondWith(fetch(e.request).then(function(r){
    var copy=r.clone();
    caches.open(CACHE).then(function(c){c.put(e.request,copy)}).catch(function(){});
    return r;
  }).catch(function(){return caches.match(e.request)}));
});
self.addEventListener('notificationclick',function(e){e.notification.close();e.waitUntil(clients.openWindow('./index.html'))});
