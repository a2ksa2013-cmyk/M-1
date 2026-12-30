var VERSION=18;
var CACHE='saqaqir-v'+VERSION;
self.addEventListener('install',function(e){self.skipWaiting()});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.map(function(k){return k===CACHE?null:caches.delete(k)}));
  }).then(function(){return self.clients.claim()}).then(function(){
    return self.clients.matchAll({type:'window'}).then(function(cs){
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
self.addEventListener('push',function(e){
  var d={title:'عالم الصقاقير',body:'عندك جديد بالمقناص'};
  try{if(e.data)d=Object.assign(d,e.data.json())}catch(err){}
  e.waitUntil(self.registration.showNotification(d.title,{body:d.body,icon:'icon-192.png',dir:'rtl',lang:'ar'}));
});
self.addEventListener('notificationclick',function(e){
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window'}).then(function(cs){
    if(cs.length)return cs[0].focus();
    return clients.openWindow('./');
  }));
});
