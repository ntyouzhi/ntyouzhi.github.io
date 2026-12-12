/* Chess-room-only cache. Bytes are SHA-256 checked before persistence/use.
   Existing working engine versions remain available to already-open pages. */
'use strict';
const MANIFEST = {"engineVersion":"rapfi-00ad9d0d28d1daea","pageVersion":"room-a5c8bed5c4bbf66a","files":[{"name":"rapfi-single-simd128.js","size":39563,"sha256":"3b74607aac203d6033c3455c31af319e6a190e84aa54cc6955bc982b0e5aa052"},{"name":"rapfi-single-simd128.wasm","size":1105309,"sha256":"e9ad428a43d6f99c2f5394ddfd05a7e6132408fb85463477a5a9aa173a12c386"},{"name":"rapfi-multi-simd128.js","size":46434,"sha256":"413b60028342b8940540b48d4636d99083fe78b42b1a15f2f379c2b79a21d2c7"},{"name":"rapfi-multi-simd128.wasm","size":1137577,"sha256":"642c79f0fd929a3679053e1b52701e82f9c1749c797e177e1b14bb025fd5a166"},{"name":"rapfi.data","size":40306406,"sha256":"2fa58b1c9e005a7b39bbddb798097a8f1ff9ceaba4c9339d87ba7d324b9d846d"}]};
const ENGINE_PREFIX='wzq-engine-',SHELL_CACHE='wzq-room-shell-v1';
const base=new URL('./',self.location.href),roomURL=new URL('wzq.html',base).href;
const manifestKey=new URL('__wzq_engine_manifest__',base).href;
const writes=new Map();
function cacheName(version){return ENGINE_PREFIX+version;}
function assetURL(name,version){return new URL('engines/rapfi-nnue/'+name+'?wzqv='+encodeURIComponent(version),base).href;}
function isolated(response,room,extra={}){
  const headers=new Headers(response.headers);headers.set('Cross-Origin-Embedder-Policy','require-corp');headers.set('Cross-Origin-Resource-Policy','same-origin');if(room)headers.set('Cross-Origin-Opener-Policy','same-origin');for(const [key,value] of Object.entries(extra))headers.set(key,value);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function verify(buffer,spec){if(buffer.byteLength!==spec.size)throw Error('缓存长度校验失败：'+spec.name);const digest=await crypto.subtle.digest('SHA-256',buffer),hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');if(hash!==spec.sha256)throw Error('SHA-256校验失败：'+spec.name);}
async function manifestFor(version){
  if(version===MANIFEST.engineVersion)return MANIFEST;
  const cache=await caches.open(cacheName(version)),entry=await cache.match(manifestKey);if(!entry)return null;
  try{const value=await entry.json();return value.engineVersion===version&&Array.isArray(value.files)?value:null;}catch(e){return null;}
}
async function broadcast(){const clients=await self.clients.matchAll({type:'window'});for(const client of clients){const url=new URL(client.url);if(url.origin===base.origin&&url.pathname===new URL(roomURL).pathname)client.postMessage({type:'WZQ_CACHE_CHANGED'});}}
async function cachedAsset(spec,version){
  const cache=await caches.open(cacheName(version)),key=assetURL(spec.name,version),entry=await cache.match(key);if(!entry)return null;
  try{const buffer=await entry.arrayBuffer();await verify(buffer,spec);return new Response(buffer,{headers:{'Content-Type':spec.name.endsWith('.js')?'application/javascript':spec.name.endsWith('.wasm')?'application/wasm':'application/octet-stream','X-Wzq-Cache':'hit','X-Wzq-Sha256':spec.sha256,'X-Wzq-Version':version}});}catch(e){await cache.delete(key);return null;}
}
async function commitAsset(response,spec,version){
  const key=assetURL(spec.name,version);if(writes.has(key))return writes.get(key);
  const work=(async()=>{const buffer=await response.arrayBuffer();await verify(buffer,spec);const cache=await caches.open(cacheName(version));await cache.put(key,new Response(buffer,{headers:{'Content-Type':spec.name.endsWith('.js')?'application/javascript':spec.name.endsWith('.wasm')?'application/wasm':'application/octet-stream','X-Wzq-Sha256':spec.sha256,'X-Wzq-Version':version}}));const manifest=await manifestFor(version);await cache.put(manifestKey,new Response(JSON.stringify(manifest)));await broadcast();return buffer;})();
  writes.set(key,work);try{return await work;}finally{if(writes.get(key)===work)writes.delete(key);}
}
async function assetResponse(request,spec,version,event){
  const hit=await cachedAsset(spec,version);if(hit)return isolated(hit,false);
  try{const response=await fetch(new Request(request,{cache:'no-store'}));if(!response.ok||response.type==='opaque')throw Error('引擎资源下载失败');
    if(spec.name.endsWith('.js')){const buffer=await response.arrayBuffer();await verify(buffer,spec);event.waitUntil(commitAsset(new Response(buffer),spec,version).catch(()=>{}));return isolated(new Response(buffer,{headers:{'Content-Type':'application/javascript'}}),false,{'X-Wzq-Cache':'network','X-Wzq-Version':version});}
    const task=commitAsset(response.clone(),spec,version);
    event.waitUntil(task.catch(()=>{}));return isolated(response,false,{'X-Wzq-Cache':'network','X-Wzq-Version':version});
  }catch(e){return isolated(new Response(String(e.message||e),{status:503}),false,{'X-Wzq-Cache':'unavailable'});}
}
async function rememberShell(response){
  if(!response.ok||response.type==='opaque')return false;
  const text=await response.text();if(!text.includes('name="wzq-build" content="'+MANIFEST.pageVersion+'"'))return false;
  const cache=await caches.open(SHELL_CACHE);await cache.put(roomURL,new Response(text,{headers:{'Content-Type':'text/html; charset=utf-8','X-Wzq-Page':MANIFEST.pageVersion}}));await broadcast();return true;
}
// Legacy entry bridge: retain verified old caches for already-open/offline clients.
async function roomResponse(request,event){
  const target=new URL('/wzq/',base.origin),source=new URL(request.url);target.search=source.search;
  try{const available=await fetch(new Request(target.href,{method:'HEAD',cache:'no-store'}));if(available.ok)return Response.redirect(target.href,302);}catch(e){}
  const cache=await caches.open(SHELL_CACHE),modern=await cache.match(new URL('/wzq/index.html',base.origin).href);
  if(modern&&/^room-[a-f0-9]{16}$/.test(modern.headers.get('X-Wzq-Page')||''))return Response.redirect(target.href,302);
  const old=await cache.match(roomURL);
  return old?isolated(old,true,{'X-Wzq-Offline':'1'}):isolated(new Response('爱五子棋室已迁移，请联网后访问 /wzq/。',{status:503}),true);
}
async function cacheStatus(version,pageVersion){
  const manifest=await manifestFor(version),cache=await caches.open(cacheName(version)),shell=await (await caches.open(SHELL_CACHE)).match(roomURL);let count=0;
  if(manifest)for(const spec of manifest.files){const entry=await cache.match(assetURL(spec.name,version));if(entry&&entry.headers.get('X-Wzq-Sha256')===spec.sha256)count++;}
  const shellReady=!!shell&&shell.headers.get('X-Wzq-Page')===pageVersion;
  return {engineVersion:version,workerVersion:MANIFEST.engineVersion,pageVersion:MANIFEST.pageVersion,count,total:manifest?.files.length||MANIFEST.files.length,shellReady,ready:!!manifest&&count===manifest.files.length&&shellReady,needsReload:pageVersion!==MANIFEST.pageVersion};
}
async function prepareCache(version,pageVersion){
  const manifest=await manifestFor(version);if(!manifest)throw Error('引擎版本已变化，请刷新应用');
  for(const spec of manifest.files){if(await cachedAsset(spec,version))continue;const key=assetURL(spec.name,version);if(writes.has(key)){await writes.get(key);continue;}const response=await fetch(new Request(key,{cache:'no-store'}));if(!response.ok)throw Error('缓存下载失败：'+spec.name);await commitAsset(response,spec,version);}
  if(pageVersion===MANIFEST.pageVersion){try{await rememberShell(await fetch(new Request(roomURL,{cache:'no-store'})));}catch(e){const old=await (await caches.open(SHELL_CACHE)).match(roomURL);if(!old)throw e;}}
  return cacheStatus(version,pageVersion);
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==base.origin)return;
  if(url.pathname===new URL(roomURL).pathname){event.respondWith(roomResponse(request,event));return;}
  const directory=base.pathname+'engines/rapfi-nnue/';if(!url.pathname.startsWith(directory))return;
  const name=url.pathname.slice(directory.length);if(!MANIFEST.files.some(spec=>spec.name===name)){event.respondWith(fetch(request).then(r=>isolated(r,false)));return;}
  const version=url.searchParams.get('wzqv');if(!version){event.respondWith(fetch(request).then(r=>isolated(r,false)));return;}
  if(!/^rapfi-[a-f0-9]{16}$/.test(version)){event.respondWith(Promise.resolve(isolated(new Response('无效引擎版本',{status:409}),false)));return;}
  event.respondWith((async()=>{const manifest=await manifestFor(version),spec=manifest?.files.find(spec=>spec.name===name);return spec?assetResponse(request,spec,version,event):isolated(new Response('引擎版本不匹配，请刷新应用',{status:409}),false);})());
});
self.addEventListener('message',event=>{
  const message=event.data||{},port=event.ports?.[0];if(!port||!event.source?.url)return;const source=new URL(event.source.url);if(source.origin!==base.origin||source.pathname!==new URL(roomURL).pathname)return;
  if(!['WZQ_CACHE_STATUS','WZQ_CACHE_PREPARE'].includes(message.type)||!/^rapfi-[a-f0-9]{16}$/.test(message.engineVersion||''))return;
  const work=(message.type==='WZQ_CACHE_PREPARE'?prepareCache(message.engineVersion,message.pageVersion):cacheStatus(message.engineVersion,message.pageVersion)).then(status=>port.postMessage({ok:true,status}),async error=>port.postMessage({ok:false,error:String(error.message||error),status:await cacheStatus(message.engineVersion,message.pageVersion)}));event.waitUntil(work);
});
