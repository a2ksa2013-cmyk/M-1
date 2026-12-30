var CACHE='qarawa-app-v83';
var VERSION=82;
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
  }).then(function(){return self.clients.claim()}).then(function(){
    return self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){
      cs.forEach(function(c){c.postMessage({type:'qarawa-sw-version',version:VERSION})});
    });
  }));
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
  if(url.search.indexOf('buildcheck=')>-1||url.search.indexOf('forceupdate=')>-1)return;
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


/* ---------- إشعارات الجهاز (Web Push) ----------
   إشعار يصل والتطبيق مغلق عند إيصال جديد أو تحديث التطبيق. */
var PUSH_VAPID='BCiX2h-x1-3nVxGyd1_z6MMu380d61-dYE0qcFY31CJUdfCproPK9lubdb12NHM5E7wmHpNrYgInJgvCzy5HXxg';
var SUPA_URL='https://jyexrwgjhepcrgnmicak.supabase.co';
var SUPA_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp5ZXhyd2dqaGVwY3Jnbm1pY2FrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxNTIzMDYsImV4cCI6MjExMzcyODMwNn0.mybqZasZ0D-MR7Y5lcQBHfrBnw7ljT-23aTvvbowM-4';
self.addEventListener('push',function(e){
  var data={};
  try{data=e.data?e.data.json():{}}catch(err){
    try{data={body:e.data?e.data.text():''}}catch(err2){data={}}
  }
  /* حذف كلمة from نهائياً من نص الإشعار الذي نكتبه */
  var cleanTxt=function(t){return String(t||'').replace(/\bfrom\b/gi,' ').replace(/[ \t]+/g,' ').replace(/ +\n/g,'\n').trim()};
  var title=cleanTxt(data.title)||'🔔 لجنة عشيرة القراوعة';
  var options={
    body:cleanTxt(data.body)||'وصل جديد إلى اللجنة، افتح التطبيق للاطلاع',
    icon:'icon.svg',badge:'icon.svg',dir:'rtl',lang:'ar',
    tag:data.tag||'qarawa',renotify:true,vibrate:[120,60,120],
    data:{url:data.url||'./index.html'}
  };
  e.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',function(e){
  e.notification.close();
  var target=(e.notification.data&&e.notification.data.url)||'./index.html';
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(function(list){
    for(var i=0;i<list.length;i++){
      if(list[i].url.indexOf('qarawa-app')>-1&&'focus' in list[i])return list[i].focus();
    }
    if(clients.openWindow)return clients.openWindow(target);
  }));
});
/* إن جدّد المتصفح اشتراك الإشعارات، نعيد الاشتراك ونحفظه سحابياً */
self.addEventListener('pushsubscriptionchange',function(e){
  e.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly:true,
      applicationServerKey:(e.oldSubscription&&e.oldSubscription.options&&e.oldSubscription.options.applicationServerKey)||urlB64ToBytes(PUSH_VAPID)
    }).then(function(sub){
      var j=sub.toJSON(),h=0,ep=j.endpoint;
      for(var i=0;i<ep.length;i++){h=((h<<5)-h+ep.charCodeAt(i))|0}
      var id='qarawa-push-sub-'+(h>>>0).toString(36)+ep.length.toString(36);
      return fetch(SUPA_URL+'/rest/v1/campaign_state?on_conflict=id',{
        method:'POST',
        headers:{'apikey':SUPA_KEY,'Authorization':'Bearer '+SUPA_KEY,
          'Content-Type':'application/json','Prefer':'resolution=merge-duplicates'},
        body:JSON.stringify({id:id,data:{endpoint:ep,keys:j.keys,member:'',memberName:'',
          ua:'',ts:Date.now(),disabled:false,renewed:true}})
      });
    }).catch(function(){})
  );
});
function urlB64ToBytes(str){
  var pad='='.repeat((4-str.length%4)%4);
  var raw=atob((str+pad).replace(/-/g,'+').replace(/_/g,'/'));
  var out=new Uint8Array(raw.length);
  for(var i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
