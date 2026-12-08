/* Only the chess room and its engine assets receive isolation headers.
   Other pages and other service-worker caches are left untouched. */
'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url),base=new URL('./',self.location.href);
  if(request.method!=='GET'||url.origin!==base.origin)return;
  const room=url.pathname===base.pathname+'wzq.html';
  if(!room&&!url.pathname.startsWith(base.pathname+'engines/rapfi-nnue/'))return;
  event.respondWith(fetch(request).then(response=>{
    if(response.type==='opaque'||response.status===0)return response;
    const headers=new Headers(response.headers);
    headers.set('Cross-Origin-Embedder-Policy','require-corp');
    headers.set('Cross-Origin-Resource-Policy','same-origin');
    if(room)headers.set('Cross-Origin-Opener-Policy','same-origin');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }));
});
