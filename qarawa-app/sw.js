var CACHE='qarawa-app-v52';
var VERSION=52;
function indexBuild(text){
  var m=String(text||'').match(/APP_BUILD='v(\d+)'/);
  return m?parseInt(m[1],10):0;
}
/* تثبيت: نجلب الصفحة بعنوان مكسور الذاكرة ونتحقق أن إصدارها يطابق
   إصدار هذا العامل قبل حفظها، فلا تُحفظ نسخة سابقة تحت اسم الجديد
   إن تأخر نشر GitHub أو خدمته ذاكرة وسيطة. */
function cacheIndex(c,tries){
  return fetch('./index.html?swinstall='+Date.now()+'-'+Math.random(),{cache:'no-store'})
    .then(function(r){return r.ok?r.text():''})
    .then(function(t){
      if(t&&indexBuild(t)>=VERSION){
        return c.put('./index.html',new Response(t,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
      }
      if(tries>1)return new Promise(function(res){setTimeout(res,2500)}).then(function(){return cacheIndex(c,tries-1)});
      return null;
    }).catch(function(){
      if(tries>1)return new Promise(function(res){setTimeout(res,2500)}).then(function(){return cacheIndex(c,tries-1)});
      return null;
    });
}
self.addEventListener('install',function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all([
      cacheIndex(c,4),
      fetch('./manifest.json',{cache:'reload'}).then(function(r){if(r.ok)return c.put('./manifest.json',r)}).catch(function(){}),
      fetch('./icon.svg',{cache:'reload'}).then(function(r){if(r.ok)return c.put('./icon.svg',r)}).catch(function(){})
    ]);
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
      var files=fd.getAll('receipt').filter(function(f){return f&&f.size});
      if(!files.length)return Response.redirect('./index.html',303);
      return caches.open('qarawa-shared').then(function(c){
        var jobs=files.map(function(f,i){
          return c.put('shared-receipt-'+i,new Response(f,{headers:{'Content-Type':f.type||'image/jpeg'}}));
        });
        jobs.push(c.put('shared-count',new Response(String(files.length),{headers:{'Content-Type':'text/plain'}})));
        return Promise.all(jobs);
      }).then(function(){return Response.redirect('./index.html?shared=whatsapp',303)});
    }).catch(function(){return Response.redirect('./index.html',303)}));
    return;
  }
  if(e.request.method!=='GET')return;
  var url=new URL(e.request.url);
  if(url.origin!==self.location.origin)return;
  if(url.pathname.slice(-5)==='sw.js')return;
  var isIndex=/\/(index\.html)?$/.test(url.pathname);
  e.respondWith(fetch(e.request,{cache:'no-store'}).then(function(r){
    if(isIndex&&r&&r.ok){
      /* إن رد الخادم أو ذاكرته الوسيطة بنسخة أقدم من إصدار هذا العامل،
         نقدّم المحفوظة الأحدث فلا يرجع التطبيق لإصدار سابق. */
      return r.clone().text().then(function(t){
        if(indexBuild(t)>=VERSION){
          caches.open(CACHE).then(function(c){
            c.put('./index.html',new Response(t,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
          }).catch(function(){});
          return r;
        }
        return caches.match('./index.html').then(function(m){return m||r});
      }).catch(function(){return r});
    }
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
