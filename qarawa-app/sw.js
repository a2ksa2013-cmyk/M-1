var CACHE='qarawa-app-v12';
self.addEventListener('install',function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(['./index.html','./manifest.json','./icon.svg'].map(function(u){
      return fetch(u,{cache:'reload'}).then(function(r){if(r.ok)return c.put(u,r)}).catch(function(){});
    }));
  }));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}));
  }).then(function(){return self.clients.claim()}));
});
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET')return;
  var url=new URL(e.request.url);
  if(url.origin!==self.location.origin)return;
  if(url.pathname.slice(-5)==='sw.js')return;
  e.respondWith(fetch(e.request,{cache:'no-store'}).then(function(r){
    if(r&&r.ok&&r.type==='basic'){
      var copy=r.clone();
      caches.open(CACHE).then(function(c){c.put(e.request,copy)}).catch(function(){});
    }
    return r;
  }).catch(function(){
    return caches.match(e.request,{ignoreSearch:true}).then(function(m){
      return m||caches.match('./index.html');
    });
  }));
});
