var CACHE='qarawa-app-v24';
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
    return Promise.all(keys.filter(function(k){return k!==CACHE&&k!=='qarawa-shared'}).map(function(k){return caches.delete(k)}));
  }).then(function(){return self.clients.claim()}));
});
self.addEventListener('fetch',function(e){
  /* مشاركة إيصال من واتساب إلى التطبيق (أندرويد) */
  if(e.request.method==='POST'&&new URL(e.request.url).pathname.slice(-12)==='share-target'){
    e.respondWith(e.request.formData().then(function(fd){
      var f=fd.get('receipt');
      if(!f)return Response.redirect('./index.html',303);
      return caches.open('qarawa-shared').then(function(c){
        return c.put('shared-receipt',new Response(f,{headers:{'Content-Type':f.type||'image/jpeg'}}));
      }).then(function(){return Response.redirect('./index.html?shared=whatsapp',303)});
    }).catch(function(){return Response.redirect('./index.html',303)}));
    return;
  }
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
