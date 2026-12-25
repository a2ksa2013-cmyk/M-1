/* لجنة عشيرة القراوعة — عمل دون اتصال */
var CACHE='qarawaa-v36';
var SHELL=['./','index.html','manifest.json','icon.svg?v=2'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(SHELL)}).then(function(){return self.skipWaiting()}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.map(function(k){return k===CACHE?null:caches.delete(k)}));
  }).then(function(){return self.clients.claim()}));
});
self.addEventListener('fetch',function(e){
  var req=e.request;
  if(req.method!=='GET')return;
  var url=new URL(req.url);
  /* مزامنة Supabase: شبكة فقط، لا تخزين مؤقت */
  if(url.hostname.indexOf('supabase.co')>-1)return;
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).then(function(res){
      var copy=res.clone();
      caches.open(CACHE).then(function(c){c.put('index.html',copy)});
      return res;
    }).catch(function(){return caches.match('index.html')}));
    return;
  }
  e.respondWith(caches.match(req).then(function(hit){
    var net=fetch(req).then(function(res){
      if(res&&(res.ok||res.type==='opaque')){
        var copy=res.clone();
        caches.open(CACHE).then(function(c){c.put(req,copy)});
      }
      return res;
    }).catch(function(){return hit});
    return hit||net;
  }));
});
