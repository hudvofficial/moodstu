// Offline guest gallery probe. No Next server, credentials, real links or network.
// Only the guest page, client code and local GET handler are exercised.
require('./contract-offline.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const ts=require('typescript'),webpack=require('webpack'),sharp=require('sharp');
const {chromium,webkit,devices}=require('playwright');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'docs/gallery-hold-fix-local');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const origin='https://guest.invalid';
const photos='https://photos.invalid/lh3.googleusercontent.com/d/';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const jpg=new Map();
const results=[];
const variants=[600,1200,2048,0];
const example=id=>({
  id, file_name:id+'.jpg',file_group:id,drive_file_id:id,gallery_id:'fake-gallery',is_selected:false,
  thumbnail_url:photos+id+'=s600',image_url:photos+id+'=s2048',
});

// Generate JPEGs with different pixels for different IDs. Full images have a
// long edge of 3600 px. The originals never leave this process and the fixture.
async function makePhotos() {
  for(const [i,id] of ['Test-01','Test-02','Test-03'].entries()){
    const landscape=i===1;
    const art=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${landscape?3600:2400}" height="${landscape?2400:3600}" viewBox="0 0 600 900" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="a" x2="0.2" y2="1"><stop stop-color="${['#426c83','#bd7367','#234c62'][i]}"/><stop offset="1" stop-color="#fbdbab"/></linearGradient></defs>
    <path fill="url(#a)" d="M0 0h600v900H0z"/><circle cx="${395-i*80}" cy="360" r="93" fill="#ffe7b0"/>
    <path fill="#717977" d="M0 500L90 395 235 557 360 469 433 502 625 419V900H0Z"/>
    <path fill="#364f53" d="M0 593L268 528 395 562 600 499V900H0Z"/>
    <path fill="#1b363d" d="M0 570Q250 730 620 580V900H0Z"/>
    <text x="40" y="278" font-family="sans-serif" font-size="28" fill="#fff">TEST / 0${i+1}</text>
    </svg>`);
    for(const n of variants) {
      const edge=n||3600;
      const bytes=await sharp(art).resize(edge,edge,{fit:'inside'}).jpeg({quality:93}).toBuffer();
      jpg.set(id+'=s'+n,bytes);
    }
  }
}

// Only resolve explicit fixture dependencies. Never load Supabase or .env.
// Auth proof and data queries are mock boundaries, not a JWT or RLS check.
function compile(file,stubs) {
  const mod={};
  const code=ts.transpileModule(read(file),{compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS
  }}).outputText;
  Function('exports','require','process',code)(mod,key=>{
    assert(Object.hasOwn(stubs,key),'unexpected import '+key);
    return stubs[key];
  },{env:{GOOGLE_DRIVE_API_KEY:'fixture-only'}});
  return mod;
}

async function fixture(options) {
  const {cap='download',unlocked=true,paid=false,password=false,noFile=false}=options;
  const accessUrl=cap+'-fixture';
  const gallery={id:'fake-gallery',title:'Album thử nghiệm',status:'shared',proofing_enabled:true,
    selection_limit:2,capability:cap,access_url:accessUrl,allow_download:unlocked,contract_id:'fake-contract'};
  const images=Array.from({length:options.count||3},(_,i)=>example('Test-'+String(i+1).padStart(2,'0')));
  if(noFile)images[0].drive_file_id=null;
  if(options.selected)images[0].is_selected=true;
  if(options.staleUrl)images[0].image_url=photos+'Test-02=s2048';
  if(options.unsized)images[0].image_url=photos+'Test-01';
  const db={from(table){
    assert(['gallery_images','contracts'].includes(table));
    const where={};
    return {select(){return this;},eq(key,value){where[key]=value;return this;},
      async maybeSingle(){
        const data=table==='gallery_images'?images.find(i=>i.id===where.id&&i.gallery_id===where.gallery_id):
          where.id===gallery.contract_id?{remaining_amount:paid?0:100,payment_status:paid?'da_thanh_toan':'chua_thanh_toan'}:null;
        return {data,error:null};
      }};
  }};
  const token=(_,capability=cap)=>Buffer.from(JSON.stringify({accessUrl,galleryId:gallery.id,capability})).toString('base64url')+'.fixture';
  const load=async (_,slug)=>{assert.equal(slug,accessUrl);return gallery;};
  const stubs={
    '@/lib/auth_utils':{},'@/lib/supabase/server':{createAdminClient:async()=>db},
    '@/lib/gallery-access':{getGalleryAccessVersion:()=>1,getGalleryCapability:g=>g.capability,
      verifyGalleryAccessProof:(key,input)=>key===token(gallery,input.capability)},
    'next/server':{NextResponse:{json:(body,{status=200}={})=>({body,status})}},
    '@/app/actions/gallery-actions':{fetchSharedGalleryByAccessUrl:load},
    react:{cache:()=>load},'@/types/gallery':{},
    './gallery-core':{getGalleryPublicSlug:()=>accessUrl,buildGalleryAccessToken:token,galleryHasPassword:()=>password,
      fetchPublicGalleryImagesPage:async()=>({images,totalCount:images.length,hasMore:false,page:0}),fetchGalleryImageCount:async()=>0}
  };
  const {getPublicGallery}=compile('app/actions/gallery-public-actions.ts',stubs);
  const {GET}=compile('app/api/gallery-download/[token]/[imageId]/route.ts',stubs);
  const data=await getPublicGallery(accessUrl);
  assert(data.success,data.error);
  assert.equal(data.data.accessToken,token(gallery,password&&cap==='select'?'view':cap));
  return {data,url:origin+'/gallery/'+accessUrl,async lookup(key,imageId){
    assert.equal(key,data.data.accessToken);
    const response=await GET(null,{params:Promise.resolve({token:key,imageId})});
    if(response.status===200){
      assert.equal(response.body.url,'https://lh3.googleusercontent.com/d/'+imageId+'=s0');
      // Only a .invalid fixture address is ever passed to the browser.
      response.body.url=photos+imageId+'=s0';
    }
    return response;
  }};
}

async function bundle(dir) {
  function put(f,s){const p=path.join(dir,f);fs.writeFileSync(p,s,'utf8');return p;}
  const entry=put('entry.tsx',`import {createRoot} from 'react-dom/client';
  import Page from '@/app/gallery/[accessUrl]/page';
  import Layout from '@/app/gallery/layout';
  import {ToasterWrapper} from '@/components/ui/toaster-wrapper';
  async function render(){
    const content=await Page({params:Promise.resolve({accessUrl:location.protocol==='about:'?window.guest.data.access_url:location.pathname.split('/').pop()}),searchParams:Promise.resolve({})});
    createRoot(document.getElementById('root')).render(<><Layout>{content}</Layout><ToasterWrapper/></>);
  }
  render();`);
  const actions=put('mock.ts',`const data=window.guest.data;
    const chosen=data.gallery_images.filter(img=>img.is_selected);
    export const getPublicGallery=async slug=>{if(slug!==data.access_url)throw Error('unexpected album');return window.guest};
    export const getPublicGalleryStats=async()=>({selectedCount:chosen.length,imageCount:data.imageCount}),
      getPublicGalleryImagesPaginated=async()=>({success:true,data:{images:data.gallery_images,hasMore:false}}),
      getClientReactions=async()=>({}),getReactionCounts=getClientReactions,getGalleryComments=getClientReactions,
      getPublicSelectedImages=async()=>chosen,getPublicSelectedImagesFull=getPublicSelectedImages,
      getLikedPhotos=async()=>[],getPublicNotedImages=getLikedPhotos,getComments=getLikedPhotos,
      getPublicGalleryWithAccess=async()=>({success:false}),
      toggleReaction=()=>{throw Error('unexpected mutation')},upsertComment=toggleReaction,toggleImageSelection=toggleReaction,
      verifyGalleryPassword=toggleReaction,customerProof=toggleReaction;`);
  const loader=put('loader.cjs',`const ts=require(${JSON.stringify(require.resolve('typescript'))});
    module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{
      jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText}`);
  await new Promise((ok,fail)=>webpack({
    mode:'production',optimization:{minimize:false},devtool:false,entry,
    output:{path:dir,filename:'app.js',publicPath:'/'},
    resolve:{alias:{'@':root},extensions:['.tsx','.ts','.js','.mjs'],modules:[path.join(root,'node_modules'),'node_modules']},
    module:{rules:[{test:/\.tsx?$/,loader}]},
    plugins:[new webpack.DefinePlugin({'process.env':'{}'}),new webpack.optimize.LimitChunkCountPlugin({maxChunks:1}),
      new webpack.NormalModuleReplacementPlugin(/^@\/app\/actions\//,actions),
      new webpack.NormalModuleReplacementPlugin(/^(?:@\/lib\/supabase|@supabase\/|@\/lib\/auth_utils|@\/lib\/google-)/,
        item=>{throw Error('external import '+item.request);})]
  },(e,stats)=>e||stats.hasErrors()?fail(e||Error(stats.toString({all:false,errors:true}))):ok()));
  const compiler=await require('@tailwindcss/node').compile(read('app/globals.css'),{base:path.join(root,'app'),onDependency(){}});
  const files=['app/gallery/layout.tsx','app/gallery/[accessUrl]/page.tsx','components/ui/toaster-wrapper.tsx','components/ui/button.tsx','components/ui/tabs-filter.tsx',
    ...['components/gallery','components/contracts/gallery'].flatMap(d=>fs.readdirSync(path.join(root,d))
      .filter(f=>f.endsWith('.tsx')).map(f=>d+'/'+f))];
  // Keep combinators inside Tailwind variants such as [&>button]:shrink-0.
  return {script:path.join(dir,'app.js'),css:compiler.build(files.map(read).join(' ').split(/[\s"'`]+/))};
}

function observe(guest){
  window.guest=guest;
  const events=window.probe=[];
  const record=(type,data={})=>events.push({type,ms:Math.round(performance.now()),...data});
  for(const name of ['touchstart','touchmove','touchend','touchcancel','contextmenu']){
    document.addEventListener(name,event=>record(name,{
      tag:event.target.tagName,filename:event.target.alt,trust:event.isTrusted,blocked:event.defaultPrevented,
      x:event.changedTouches?.[0]?.clientX,width:event.target.naturalWidth,src:event.target.currentSrc?.split('/').pop(),points:event.touches?.length,
    }),{passive:true});
  }
  const original=window.fetch.bind(window);
  window.fetch=async (input,init)=>{
    const url=new URL(String(input),location.protocol==='about:'?'https://guest.invalid':location.href);
    const api=url.pathname.startsWith('/api/gallery-download/');
    record(api?'lookup':'file',{id:url.pathname.split('/').pop()});
    try{const res=await original(input,init);record(api?'lookup-result':'file-result',{status:res.status});return res;}
    catch(e){record('fetch-error');throw e;}
  };
  document.addEventListener('click',e=>{
    if(e.target.matches('a[download]'))record('link',{filename:e.target.download});
  },true);
  let prev,prevSrc;
  function frame(){
    const layer=document.querySelector('[data-photo-layer]');
    const img=layer?.querySelector('img:last-child');
    const src=img?(img.currentSrc||img.src).split('/').pop():'';
    if(layer&&img&&src!==prevSrc)record('layer',{src,ready:img.complete&&img.naturalWidth>0});
    prevSrc=src;
    if(window.sampling){
      const now=performance.now();
      let filled=false;
      for(const el of layer?.querySelectorAll('img')||[])if(el.complete&&el.naturalWidth>0&&getComputedStyle(el).visibility==='visible')filled=true;
      if(prev)record('frame',{gap:Math.round(now-prev),filled});
      prev=now;
    }else prev=0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  let text='';
  new MutationObserver(()=>{
    const next=Array.from(document.querySelectorAll('[data-sonner-toast]')).map(el=>el.textContent).join(' / ');
    if(next&&next!==text)record('toast',{text:next.slice(0,180)});
    text=next;
  }).observe(document,{subtree:true,childList:true,characterData:true});
}

// Windows Playwright WebKit blocks even intercepted navigations and file URLs
// in offline mode. Keep offline on. Supply the same JPEG bytes as data URLs
// and provide tab-local storage for the opaque about:blank document.
async function embeddedWebKit(p,html,sample,failFull) {
  await p.setContent(html);
  const bytes=Object.fromEntries(Array.from(jpg,([id,buf])=>[id,buf.toString('base64')]));
  await p.evaluate(({bytes,photos,failFull})=>{
    window.rejectOriginal=failFull;
    for(const name of ['localStorage','sessionStorage']){
      const memory=new Map();
      Object.defineProperty(window,name,{value:{getItem:k=>memory.get(k)??null,
        setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),clear:()=>memory.clear()}});
    }
    if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=>'00000000-0000-4000-8000-000000000321'});
    window.fetch=async input=>{
      if(!String(input).startsWith('/api/gallery-download/'))throw Error('unexpected WebKit fetch');
      const {body,status}=await window.offlineLookup(String(input));
      return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
    };
    const map=s=>typeof s==='string'&&s.includes(photos)?
      s.replace(/https:\/\/photos\.invalid\/lh3\.googleusercontent\.com\/d\/(Test-\d+=s\d+)/g,(_,id)=>{
        if(!bytes[id])throw Error('unexpected image '+id);
        const bad=window.rejectOriginal&&id==='Test-01=s0';
        return 'data:image/jpeg;base64,'+(bad?'AQID':bytes[id])+'#/'+id;
      }):s;
    const proto=HTMLImageElement.prototype;
    for(const property of ['src','srcset']){
      const desc=Object.getOwnPropertyDescriptor(proto,property);
      Object.defineProperty(proto,property,{...desc,set(value){desc.set.call(this,map(value));}});
    }
    const original=proto.setAttribute;
    proto.setAttribute=function(key,value){
      return original.call(this,key,/^src(set)?$/i.test(key)?map(value):value);
    };
  },{bytes,photos,failFull});
  await p.evaluate(observe,sample.data);
}

async function openGuest(browser,files,options,run){
  const {name,width=390,height=844,ios=false,webview=false,fullDelay=0,failFull=false,
    cors=true,downloadDelay=0}=options;
  if(process.env.GALLERY_HOLD_CASES&&!process.env.GALLERY_HOLD_CASES.split(',').includes(name))return;
  let failing=failFull;
  const sample=await fixture(options);
  const embedded=browser.browserType().name()==='webkit';
  const html='<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+files.css+'</style></head><body><div id="root"></div></body></html>';
  const desktop=!!options.desktop;
  const device=devices[desktop?'Desktop Chrome':ios?'iPhone 13':'Pixel 5'];
  let userAgent=device.userAgent;
  if(webview)userAgent=userAgent.replace(/Version\/[^ ]+ /,'').replace(/ Safari\/.*/,'')+' Zalo-Fake/1.0';
  const context=await browser.newContext({offline:true,acceptDownloads:true,serviceWorkers:'block',isMobile:!desktop,hasTouch:!desktop,
    viewport:{width,height},screen:{width,height},deviceScaleFactor:device.deviceScaleFactor,userAgent,
    locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh'});
  const errors=[],saved=[],routes=[],blocks=[];
  const p=await context.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('download',d=>{
    saved.push((async()=>{
      const filename=d.suggestedFilename();
      const flow=await d.createReadStream(),parts=[];
      for await (const bytes of flow)parts.push(bytes);
      const file=Buffer.concat(parts);
      const expected=jpg.get(filename.replace('.jpg','=s0'));
      assert(expected&&expected.equals(file),'wrong photo or content');
      const {width,height}=await sharp(file).metadata();
      await d.delete();
      return {filename,bytes:file.length,width,height,exact:true};
    })().catch(e=>{errors.push(e.message);return {error:e.message};}));
  });
  let releaseLookup;
  const heldLookup=options.holdLookup?new Promise(resolve=>{releaseLookup=resolve;}):null;
  const lookup=async path=>{
    const [,key,id]=path.split('/').slice(-3);
    const {body,status}=await sample.lookup(key,id);
    routes.push({kind:'lookup',id,status});
    if(heldLookup)await heldLookup;
    if(options.invalidLookup)body.url=photos+id+'=s600';
    if(options.wrongPhoto)body.url=photos+'Test-02=s0';
    if(options.lookupStatuses){
      const forced=options.lookupStatuses[routes.filter(r=>r.kind==='lookup').length-1];
      if(forced){
        routes.at(-1).status=forced;
        return {body:{error:'Lỗi thử nghiệm '+forced},status:forced};
      }
    }
    return {body,status};
  };
  if(embedded)await p.exposeFunction('offlineLookup',lookup);
  await context.route('**/*',async route=>{
    const request=route.request(),url=request.url(),u=new URL(url);
    try{
      if(url===sample.url&&request.resourceType()==='document'){
        return await route.fulfill({contentType:'text/html',body:html});
      }
      if(u.origin===origin&&u.pathname.startsWith('/api/gallery-download/')){
        const {body,status}=await lookup(u.pathname);
        return await route.fulfill({status,json:body});
      }
      if(url.startsWith(photos)){
        const key=url.slice(photos.length);
        assert(jpg.has(key),'unknown fixture asset '+key);
        const full=key.endsWith('=s0'),asFetch=request.resourceType()==='fetch';
        const wait=asFetch?downloadDelay:full&&key.startsWith('Test-01=')?fullDelay:0;
        const badPreview=options.failPreview&&!asFetch&&/^Test-01=s(1200|2048)$/.test(key);
        const failOnce=options.failOnce&&asFetch&&!routes.some(event=>event.kind==='fetch');
        const status=badPreview||failOnce||(failing&&full&&!asFetch&&key.startsWith('Test-01='))?503:asFetch&&options.fileStatus||200;
        routes.push({kind:request.resourceType(),key,status});
        if(wait)await delay(wait);
        if(p.isClosed())return;
        return await route.fulfill({status,contentType:asFetch&&options.mime||'image/jpeg',
          body:asFetch&&options.badBody!==undefined?options.badBody:status===200?jpg.get(key):Buffer.alloc(0),
          headers:{'access-control-allow-origin':!asFetch||cors?origin:'https://elsewhere.invalid'}});
      }
      blocks.push(u.hostname+' '+request.resourceType());
      return await route.abort();
    }catch(e){if(!p.isClosed()&&!request.failure())errors.push(String(e));}
  });
  if(!embedded)await p.addInitScript(observe,sample.data);
  const layer=p.locator('[data-photo-layer]');
  const first=p.locator('div[role=button] img[alt="Test-01.jpg"]').first();
  const button=p.getByRole('button',{name:'Tải xuống',exact:true});
  const cx=Math.floor(width/2),cy=Math.floor(height/2);
  const cdp=embedded?null:await context.newCDPSession(p);
  if(options.homeIndicator)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom:options.homeIndicator}});
  const touch=async(type,...points)=>{
    if(cdp)return cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({id,x,y}))});
    // Playwright WebKit on Windows has no native iOS touch-and-hold. Replay the
    // JS gesture only, and report separately from trusted Chromium touch input.
    await p.evaluate(({type,points})=>{
      if(type==='touchStart')window.fingerTarget=document.elementFromPoint(...points[0]);
      const el=window.fingerTarget;
      const ev=new Event(type.toLowerCase(),{bubbles:true,cancelable:true});
      const touches=points.map(([clientX,clientY],identifier)=>({clientX,clientY,identifier,target:el}));
      Object.defineProperties(ev,{touches:{value:touches},changedTouches:{value:touches.length?touches:window.lastPoints}});
      window.lastPoints=touches;
      el.dispatchEvent(ev);
    },{type,points});
  };
  const hold=async(ms=720,x=cx,y=cy)=>{
    await touch('touchStart',[x,y]);await p.waitForTimeout(ms);await touch('touchEnd');
  };
  async function open(){
    if(desktop)await first.click();else await first.tap();
    await layer.waitFor();
    if(sample.data.data.capability==='select'&&!sample.data.data.needsPassword){
      await p.getByRole('button',{name:'Bỏ qua',exact:true}).tap();
    }
    await p.waitForFunction(()=>document.querySelector('[data-photo-layer] img')?.naturalWidth>0);
  }
  const ready=async(id='Test-01')=>{
    await p.waitForFunction(id=>{
      const top=document.elementFromPoint(Math.floor(innerWidth/2),Math.floor(innerHeight/2));
      return top?.currentSrc?.endsWith(id+'=s0')&&top.complete&&top.naturalWidth>0;
    },id);
  };
  const surface=()=>p.evaluate(([x,y])=>{
    const el=document.elementFromPoint(x,y),s=getComputedStyle(el);
    const ev=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});
    const allowed=el.dispatchEvent(ev);
    const {width,height}=el.getBoundingClientRect();
    return {tag:el.tagName,src:el.currentSrc?.split('/').pop(),width:el.naturalWidth,height:el.naturalHeight,
      box:[Math.round(width),Math.round(height)],callout:s.getPropertyValue('-webkit-touch-callout')||'unsupported',
      contextmenu:allowed,loading:document.body.innerText.includes('Đang tải ảnh gốc'),
      overflow:document.documentElement.scrollWidth-innerWidth};
  },[cx,cy]);
  const snap=key=>p.screenshot({path:path.join(out,key+'.png'),scale:'css'});
  const log=()=>p.evaluate(()=>window.probe.filter(e=>e.type!=='frame'));
  const sampleFrames=on=>p.evaluate(v=>{window.sampling=v;},on);
  const report={name,width,height,engine:browser.browserType().name(),input:desktop?'mouse':embedded?'DOM replay':'CDP touch'};
  try{
    if(embedded)await embeddedWebKit(p,html,sample,failFull);else await p.goto(sample.url);
    await p.addScriptTag({path:files.script});
    await first.waitFor();
    await first.evaluate(el=>el.decode());
    await p.waitForTimeout(200);
    await run({p,first,layer,button,cx,cy,touch,hold,open,ready,surface,snap,log,saved,routes,sampleFrames,report,releaseLookup,
      restore:async()=>{failing=false;await p.evaluate(()=>{window.rejectOriginal=false;});}});
    await p.waitForTimeout(180);
    report.files=await Promise.all(saved);
    report.events=await log();
    report.requests=routes;
    report.frames=await p.evaluate(()=>{
      const frames=window.probe.filter(e=>e.type==='frame');
      if(!frames.length)return null;
      const gaps=frames.map(x=>x.gap).sort((a,b)=>a-b);
      return {count:gaps.length,p95ms:gaps[Math.floor(gaps.length*.95)],maxMs:gaps.at(-1),
        over50ms:gaps.filter(n=>n>50).length,withoutLoadedImage:frames.filter(e=>!e.filled).length};
    });
    assert.deepEqual(blocks,[]);
    assert.deepEqual(errors,[]);
    results.push(report);
    const evidence=process.env.GALLERY_HOLD_CASES?'focused.json':'observations.json';
    fs.writeFileSync(path.join(out,evidence),JSON.stringify(results,null,2)+'\n','utf8');
    console.log('OBSERVED',name,JSON.stringify({files:report.files.map(f=>f.filename),lookups:routes.filter(r=>r.kind==='lookup').map(r=>r.status),
      frames:report.frames,notes:report.notes}));
  }catch(e){
    console.error('probe failed',String(e));
    console.error(name,errors,blocks,'page', (await p.locator('body').innerText()).slice(-440),
      'events',JSON.stringify((await log().catch(()=>[])).slice(-9)), 'routes',routes.slice(-6));
    throw e;
  }finally{releaseLookup?.();await context.close();}
}

const lookups=d=>d.routes.filter(r=>r.kind==='lookup');
function assertPhoto(info,id='Test-01'){
  assert.equal(info.tag,'IMG');
  assert.equal(info.src,id+'=s0');
  assert.equal(Math.max(info.width,info.height),3600);
  assert(info.contextmenu&&!info.loading&&info.overflow<=1);
}
async function waitDownloads(d,count){
  await d.p.waitForFunction(n=>window.probe.filter(e=>e.type==='link').length>=n,count);
  for(let n=0;n<100&&d.saved.length<count;n++)await delay(25);
  assert.equal(d.saved.length,count);
  for(const item of await Promise.all(d.saved))assert(item.exact);
}
async function regular(d){
  await d.open();
  await d.ready();
  d.report.before=await d.surface();
  assertPhoto(d.report.before);
  assert(await d.button.isVisible());
  await d.sampleFrames(true);
  await d.hold();
  await waitDownloads(d,1);
  await d.p.waitForTimeout(235);
  await d.sampleFrames(false);
  assert.equal(lookups(d).length,1);
  assert.equal((await d.saved[0]).filename,'Test-01.jpg');
  assert.equal(d.routes.filter(r=>r.kind==='image'&&r.key==='Test-01=s0').length,1,'original rendered once');
  const events=await d.log();
  const start=events.filter(e=>e.type==='touchstart').at(-1);
  assert(start.trust&&start.tag==='IMG');
  const triggerMs=events.find(e=>e.type==='lookup').ms-start.ms;
  const linkMs=events.find(e=>e.type==='link').ms-start.ms;
  d.report.notes={triggerMs,linkMs};
  if(d.report.name==='android')await d.snap('android');
}
async function swipe(d,delta){
  await d.touch('touchStart',[d.cx,d.cy]);
  for(let i=1;i<=7;i++){
    await d.touch('touchMove',[d.cx+delta*i/7,d.cy+1]);
    await delay(24);
  }
  await delay(395);
  await d.touch('touchEnd');
}
async function deliberate(d){
  const {cx,cy,touch,p,report,layer}=d;
  await d.open();await d.ready();
  await d.hold(260);
  await delay(340);
  assert.equal(lookups(d).length,0,'short hold');
  await touch('touchStart',[cx,cy]);await delay(270);await touch('touchCancel');await delay(335);
  assert.equal(lookups(d).length,0,'cancel');
  await swipe(d,-100);
  await d.ready('Test-02');
  assert.equal(lookups(d).length,0,'swipe');
  assertPhoto(await d.surface(),'Test-02');
  const scale=()=>layer.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
  await p.touchscreen.tap(cx,cy);await p.touchscreen.tap(cx,cy);
  await delay(95);
  assert(await scale()>1);
  await d.hold();
  assert.equal(lookups(d).length,0,'holding a zoomed photo');
  await p.touchscreen.tap(cx,cy);await p.touchscreen.tap(cx,cy);
  await delay(110);
  assert.equal(await scale(),1);
  await touch('touchStart',[cx-25,cy],[cx+25,cy]);
  await touch('touchMove',[cx-49,cy],[cx+49,cy]);
  await delay(650);
  await touch('touchEnd');
  assert.equal(lookups(d).length,0,'two fingers');
  assert(await scale()>1);
  await p.touchscreen.tap(cx,cy);await p.touchscreen.tap(cx,cy);
  await delay(100);
  assert.equal(await scale(),1);
  await touch('touchStart',[cx,cy]);
  await delay(90);await touch('touchMove',[cx+10,cy]);await delay(565);await touch('touchEnd');
  const drift10=lookups(d).length;
  await delay(350);
  await touch('touchStart',[cx,cy]);
  await delay(90);await touch('touchMove',[cx+3,cy]);await delay(565);await touch('touchEnd');
  await waitDownloads(d,drift10+1);
  assert.equal((await d.saved.at(-1)).filename,'Test-02.jpg');
  assert.equal((await d.saved.at(-1)).width,3600);
  report.notes={short:0,cancel:0,swipe:0,holdZoomed:0,pinch:0,drift10,drift3:lookups(d).length-drift10};
  await d.snap('after-swipe');
}

async function nativeBranch(d){
  await d.open();
  await d.ready();
  const orig=d.report.before=await d.surface();
  assertPhoto(orig);
  if(d.report.engine==='webkit'){
    const data=await d.p.evaluate(()=>document.elementFromPoint(Math.floor(innerWidth/2),Math.floor(innerHeight/2)).currentSrc.split(',')[1].split('#')[0]);
    assert(jpg.get(orig.src).equals(Buffer.from(data,'base64')),'WebKit at wrong source');
    d.report.exactBytesInTopImage=true;
  }
  await d.sampleFrames(true);
  await d.hold(820);
  await d.p.waitForTimeout(150);
  await d.sampleFrames(false);
  assert.equal(d.saved.length,0);
  assert.equal(lookups(d).length,0);
  assert(!await d.p.locator('dialog[open]').count());
  const start=(await d.log()).filter(e=>e.type==='touchstart').at(-1);
  assert.equal(start.tag,'IMG');
  assert.equal(start.blocked,false);
  d.report.notes={top:orig.src,nativeMenu:'not observable',trustedHold:start.trust,hasButton:await d.button.isVisible()};
  if(d.report.name==='webkit')await d.snap('webkit');
  if(d.report.name==='webkit-in-app'){
    await d.button.tap();
    await d.p.locator('[data-sonner-toast]').filter({hasText:'Mở bằng trình duyệt'}).waitFor();
    await delay(350);
    await d.snap('ios-in-app-hint');
  }
}
async function grid(d){
  const allowed=await d.first.evaluate(el=>el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true})));
  assert(!allowed,'must not allow saving a thumbnail');
  const b=await d.first.boundingBox();
  await d.hold(700,Math.round(b.x+b.width/2),Math.round(b.y+b.height/2));
  await delay(300);
  assert.equal(lookups(d).length,0);
  const start=(await d.log()).find(e=>e.type==='touchstart');
  d.report.notes={target:start.tag,src:start.src,contextmenu:allowed,opensViewerAfterRelease:await d.layer.isVisible()};
}

async function overlap(d){
  await d.open();
  await d.ready();
  if(d.report.name==='button-twice'){await d.button.tap();await delay(130);}
  else await d.hold(610);
  assert.equal(lookups(d).length,1);
  const before=(await d.log()).filter(e=>e.type==='link').length;
  assert.equal(before,0);
  if(d.report.name==='hold-and-button'||d.report.name==='button-twice')await d.button.tap();else await d.hold(655);
  await delay(1950);
  const events=await d.log();
  const links=events.filter(e=>e.type==='link');
  assert(links.length>=1);
  const transfer=events.find(e=>e.type==='file-result');
  const concurrent=events.filter(e=>e.type==='lookup'&&e.ms<transfer.ms).length;
  d.report.notes={lookups:lookups(d).length,links:links.length,saved:d.saved.length,concurrent};
  assert.equal(concurrent,1,'same photo requested concurrently');
  assert.equal(lookups(d).length,1);
  assert.equal(links.length,1);
  await waitDownloads(d,1);
  await d.snap(d.report.name);
}

async function reopen(d){
  await d.open();await d.ready();
  await d.hold(610);
  await d.p.getByRole('dialog').getByRole('button',{name:'Đóng',exact:true}).tap();
  await d.layer.waitFor({state:'hidden'});
  if(d.report.name==='selection-same'){
    await d.p.getByRole('button',{name:'Tải 1 ảnh',exact:true}).tap();
  }else{
    await d.open();await d.ready();
    await d.button.tap();
  }
  assert.equal(d.saved.length,0,'control overlap');
  await waitDownloads(d,1);
  assert.equal(lookups(d).length,1,'same photo after reopening');
  if(d.report.name==='reopen-same'){
    await d.hold(630);
    await waitDownloads(d,2);
    assert.equal(lookups(d).length,2,'intentional download after completion');
  }
  d.report.notes={fileCount:d.saved.length,requests:lookups(d).length};
}

async function unavailable(d){
  await d.open();await d.ready();
  const surface=d.report.before=await d.surface();
  assertPhoto(surface);
  const hasButton=await d.button.isVisible();
  await d.hold();
  assert.equal(d.saved.length,0);
  assert.equal(lookups(d).length,0);
  d.report.notes={hasButton,callout:surface.callout,top:surface.src};
  assert(!hasButton);
}

async function failureNotice(d){
  const error=d.p.locator('[data-sonner-toast][data-type="error"]');
  await error.first().waitFor({timeout:7200});
  const msg=await error.first().innerText();
  assert.doesNotMatch(msg,/Blob download failed|Failed to fetch/);
  assert.equal(await d.p.locator('[data-sonner-toast][data-type="loading"]').count(),0);
  return msg;
}

async function denied(d){
  await d.open();
  await d.ready();
  assert(await d.button.isVisible());
  await d.hold();
  const error=await failureNotice(d);
  const events=await d.log();
  assert.equal(d.saved.length,0);
  const responses=lookups(d).map(r=>r.status);
  const first=events.filter(e=>e.type==='touchstart').at(-1);
  const failed=events.findLast(e=>e.type==='toast'&&e.text.includes('Không thể tải'));
  const transient=d.report.name==='cors-failure';
  assert.equal(responses.length,transient?3:1,'wrong retry count');
  assert.match(error,transient?/kết nối|mạng/i:d.report.name==='select-locked'?/Tính năng tải ảnh gốc chưa được kích hoạt cho album này/:/Vui lòng hoàn thành thanh toán hợp đồng để tải ảnh gốc/);
  d.report.notes={responses,elapsedMs:failed?failed.ms-first.ms:null,error:failed?.text};
  await delay(450);
  if(d.report.name==='select-locked'){
    await d.snap('locked');
    await delay(5100);
    d.report.notes.after5s=await d.p.locator('[data-sonner-toast]').allTextContents();
    assert.deepEqual(d.report.notes.after5s,[]);
    await d.snap('locked-after-retry');
  }
  if(d.report.name==='cors-failure')await d.snap('network-error');
}

// No popup ever leaves the test page. Check the synchronously reserved tab,
// its target, and closing it if the access check fails.
async function iosButton(d){
  const {p,report}=d;
  const blocked=report.name==='ios-popup-blocked';
  const denied=report.name.includes('denied');
  await p.evaluate(blocked=>{
    window.tabs=[];
    window.open=()=>{
      const tab={beforeLookup:!window.probe.some(e=>e.type==='lookup'),location:{href:''},closed:false,close(){this.closed=true;}};
      window.tabs.push(tab);
      return blocked?null:tab;
    };
  },blocked);
  const selection=report.name.includes('selection');
  if(!selection){await d.open();await d.ready();}
  const button=selection?p.getByRole('button',{name:'Tải 1 ảnh',exact:true}):d.button;
  await button.tap();
  if(blocked){
    await p.locator('[data-sonner-toast]').filter({hasText:'chặn mở tab'}).waitFor();
    assert.equal(lookups(d).length,0);
  }else{
    if(!selection){
      await button.tap();
      assert.equal((await d.log()).filter(e=>e.type==='lookup-result').length,0,'two taps before response');
      d.releaseLookup();
    }
    await p.waitForFunction(()=>window.tabs.some(t=>t.location.href||t.closed));
    assert.equal(lookups(d).length,1);
    if(denied)assert.match(await failureNotice(d),/thanh toán hợp đồng|chưa được kích hoạt/);
  }
  const tabs=await p.evaluate(()=>window.tabs.map(t=>({href:t.location.href,beforeLookup:t.beforeLookup,closed:t.closed})));
  assert.equal(tabs.length,1);
  assert(tabs[0].beforeLookup);
  assert.equal(tabs[0].closed,denied);
  assert.equal(tabs[0].href,denied||blocked?'':photos+'Test-01=s0');
  assert.equal(d.saved.length,0);
  report.notes={popupStub:true,blocked,denied,...tabs[0]};
}

async function realPopup(d) {
  await d.open();await d.ready();
  const opened=d.p.waitForEvent('popup',{timeout:6000});
  const received=d.p.context().waitForEvent('response',{
    predicate:r=>r.request().resourceType()==='document'&&r.url()===photos+'Test-01=s0',timeout:7200,
  });
  const popups=[];
  d.p.on('popup',page=>popups.push(page));
  await d.button.tap();
  const popup=await opened;
  await d.button.tap();
  assert.equal((await d.log()).filter(e=>e.type==='lookup-result').length,0);
  d.releaseLookup();
  const image=await received;
  const bytes=await image.body();
  assert(jpg.get('Test-01=s0').equals(bytes));
  await popup.waitForFunction(()=>document.images[0]?.naturalHeight===3600);
  const shot=await popup.evaluate(()=>({source:document.images[0].currentSrc.split('/').at(-1),
    width:document.images[0].naturalWidth,height:document.images[0].naturalHeight,opener:!!window.opener}));
  assert.equal(shot.source,'Test-01=s0');
  assert(!shot.opener);
  assert.equal(popups.length,1);
  assert.equal(lookups(d).length,1);
  d.report.notes={...shot,tabCount:popups.length,exactBytes:true};
  await popup.screenshot({path:path.join(out,'original-tab.png'),scale:'css'});
  await popup.close();
}

async function retryLimit(d){
  await d.open();await d.ready();
  await d.hold(650);
  await d.button.tap();
  const error=await failureNotice(d);
  const statuses=lookups(d).map(r=>r.status);
  assert.deepEqual(statuses,[503,503,503]);
  assert.equal(d.saved.length,0);
  await d.button.tap();
  await waitDownloads(d,1);
  assert.equal(lookups(d).length,4);
  await d.p.waitForTimeout(5100);
  const after5s=await d.p.locator('[data-sonner-toast]').allTextContents();
  assert.deepEqual(after5s,[]);
  d.report.notes={statuses,error,manualRetry:true,after5s};
}

async function badFile(d){
  await d.open();await d.ready();await d.button.tap();
  const error=await failureNotice(d);
  assert.equal(d.saved.length,0);
  assert.equal(lookups(d).length,1);
  assert.equal(d.routes.filter(r=>r.kind==='fetch').length,d.report.name.endsWith('-url')?0:1);
  d.report.notes={error};
}

async function wrongOriginal(d){
  await d.open();
  await d.p.waitForFunction(()=>!document.body.innerText.includes('Đang tải ảnh gốc'));
  const top=await d.surface();
  d.report.before=top;
  assert(!top.contextmenu,'must not save another photo as the original');
  assert(!top.src.endsWith('=s0'));
  assert(await d.p.getByRole('alert').filter({hasText:'mở lại album'}).isVisible());
  assert(!await d.button.isVisible(),'wrong preview must not offer a different download');
  await d.hold();
  assert.equal(lookups(d).length,0);
  d.report.notes={mismatchedSource:top.src,canSave:top.contextmenu};
  assert.equal(d.saved.length,0);
}

async function desktopButton(d){
  await d.open();await d.ready();
  d.report.before=await d.surface();
  assertPhoto(d.report.before);
  await d.button.dblclick({delay:90});
  await waitDownloads(d,1);
  assert.equal(lookups(d).length,1);
  assert.equal((await d.saved[0]).filename,'Test-01.jpg');
  await d.p.keyboard.press('ArrowRight');
  await d.ready('Test-02');
  assertPhoto(await d.surface(),'Test-02');
  await d.button.click();await waitDownloads(d,2);
  assert.equal((await d.saved[1]).filename,'Test-02.jpg');
  d.report.notes={doubleClickFiles:1,afterKeyboard:'Test-02.jpg'};
  await d.snap('desktop-check');
}

async function nativeSwipe(d){
  await d.open();await d.ready();
  await swipe(d,-108);await d.ready('Test-02');
  const landscape=d.report.before=await d.surface();
  assertPhoto(landscape,'Test-02');
  assert.equal(landscape.width,3600);
  await d.hold(670);
  await d.snap('webkit-swiped');
  await swipe(d,108);await d.ready();
  const portrait=d.report.after=await d.surface();
  assertPhoto(portrait);
  assert.equal(portrait.height,3600);
  assert.equal(lookups(d).length,0);
  assert.equal(d.saved.length,0);
  d.report.notes={afterSwipe:landscape.src,afterReturn:portrait.src};
}

async function changeBeforeLoad(d){
  await d.open();
  await d.p.waitForFunction(()=>document.body.innerText.includes('Đang tải ảnh gốc'));
  await d.p.waitForFunction(()=>document.querySelector('[data-photo-layer] img:last-child')?.src.endsWith('Test-01=s0'));
  const before=d.report.before=await d.surface();
  assert.equal(before.contextmenu,false);
  await swipe(d,-120);
  await d.ready('Test-02');
  assertPhoto(await d.surface(),'Test-02');
  await d.p.waitForTimeout(1350);
  const after=d.report.after=await d.surface();
  assertPhoto(after,'Test-02');
  assert.equal(await d.p.getByRole('button',{name:'Thử lại ảnh gốc'}).count(),0);
  await d.hold();
  if(d.report.name.startsWith('ios'))assert.equal(lookups(d).length,0);
  else {
    await waitDownloads(d,1);
    assert.equal((await d.saved[0]).filename,'Test-02.jpg');
    assert.deepEqual(lookups(d).map(r=>r.id),['Test-02']);
  }
  d.report.notes={before:before.src,after:after.src};
}

async function errorThenRepeat(d){
  await d.open();await d.ready();
  await d.button.tap();
  const error=await failureNotice(d);
  assert.equal(lookups(d).length,1);
  assert.equal(d.saved.length,0);
  await d.hold();
  await waitDownloads(d,1);
  const statuses=lookups(d).map(r=>r.status);
  assert.deepEqual(statuses,[404,200]);
  d.report.notes={error,statuses};
}

async function early(d){
  const {report}=d;
  await d.open();
  await d.p.waitForFunction(()=>/=s(1200|2048)$/.test(document.querySelector('[data-photo-layer] img')?.currentSrc||''));
  report.before=await d.surface();
  await d.sampleFrames(true);
  await d.hold();
  report.during=await d.surface();
  if(report.name==='ios-slow')await d.snap('ios-slow');
  if(!report.name.includes('broken'))await d.ready();else await d.p.waitForTimeout(300);
  await d.p.waitForTimeout(160);
  await d.sampleFrames(false);
  report.after=await d.surface();
  if(report.name.startsWith('ios')||report.name.startsWith('webkit')){
    assert.equal(lookups(d).length,0);
  }else await waitDownloads(d,1);
  if(report.name.includes('broken')){
    assert.notEqual(report.after.src,'Test-01=s0');
    assert.equal(report.after.contextmenu,false,'preview must not offer native save after failure');
    const retry=d.p.getByRole('button',{name:'Thử lại ảnh gốc',exact:true});
    assert(await retry.isVisible());
    assert((await d.p.getByRole('alert').filter({hasText:'bản xem trước'}).count())>0);
    assert(report.after.overflow<=1);
    await d.snap(report.name);
    await d.restore();
    await retry.tap();
    await d.ready();
    report.recovered=await d.surface();
    assertPhoto(report.recovered);
    assert(!await retry.isVisible());
    await d.hold();
    assert.equal(lookups(d).length,0);
    await d.snap(report.name+'-recovered');
  }else{
    assert.equal(report.before.contextmenu,false,'no native save while original is loading');
    assert(report.before.loading&&report.during.loading);
    assertPhoto(report.after);
    assert.deepEqual(report.before.box,report.after.box);
  }
  report.notes={heldOn:report.during.src,busy:report.during.loading,final:report.after.src,notice:report.after.loading};
}

// Stress the same path with a high-entropy JPEG, without remote assets.
async function largeImage(chrome,files) {
  if(process.env.GALLERY_HOLD_CASES&&!process.env.GALLERY_HOLD_CASES.split(',').includes('large-android'))return;
  const original=jpg.get('Test-01=s0');
  const width=2400,height=3600;
  const raw=await sharp(original).removeAlpha().raw().toBuffer();
  let seed=32761;
  for(let i=0;i<raw.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    raw[i]=Math.min(255,Math.max(0,raw[i]+(seed>>>26)-32));
  }
  const large=await sharp(raw,{raw:{width,height,channels:3}}).jpeg({quality:98,chromaSubsampling:'4:4:4'}).toBuffer();
  assert(large.length>8000000);
  jpg.set('Test-01=s0',large);
  try{
    await openGuest(chrome,files,{name:'large-android',fullDelay:1250,downloadDelay:350},async d=>{
      await early(d);
      const log=await d.log();
      const start=log.filter(e=>e.type==='touchstart').at(-1);
      d.report.notes.bytes=large.length;
      d.report.notes.lookupMs=log.find(e=>e.type==='lookup').ms-start.ms;
      d.report.notes.anchorMs=log.find(e=>e.type==='link').ms-start.ms;
    });
  }finally{jpg.set('Test-01=s0',original);}
}


async function holdWhileChanging(d){
  await d.open();
  await d.ready();
  const buttons=d.report.name==='buttons-change';
  if(buttons){await d.button.tap();await delay(120);}else await d.hold(615);
  assert.equal(lookups(d).length,1);
  await swipe(d,-120);
  await d.ready('Test-02');
  assertPhoto(await d.surface(),'Test-02');
  if(buttons)await d.button.tap();else await d.hold(685);
  await waitDownloads(d,2);
  const events=await d.log(),lookup=events.filter(e=>e.type==='lookup');
  const firstDone=events.find(e=>e.type==='file-result');
  assert.deepEqual(lookup.map(e=>e.id),['Test-01','Test-02']);
  assert.deepEqual((await Promise.all(d.saved)).map(f=>f.filename).sort(),['Test-01.jpg','Test-02.jpg']);
  assert(lookup[1].ms<firstDone.ms,'should allow a second image without waiting for the first');
  d.report.notes={separateFiles:true,secondBeforeFirst:lookup[1].ms<firstDone.ms};
}
async function retryCheck(d){
  await d.open();await d.ready();
  await d.hold(720);
  await waitDownloads(d,1);
  const requests=lookups(d).length;
  assert.equal(requests,2);
  await d.p.waitForTimeout(5150);
  const after=await d.p.locator('[data-sonner-toast]').allTextContents();
  d.report.notes={requests,after5s:after};
  await d.snap(d.report.name==='temporary-429'?'recovered-429':'recovered-after-retry');
  assert.deepEqual(after,[],'loading toast left behind');
}


// The 30 grid entries have distinct IDs, names and bytes. Reuse the three
// synthetic drawings with a JPEG comment for the extra fixtures.
async function scrollAlbum(chrome,files){
  const keys=[];
  try{
    for(let i=4;i<=30;i++)for(const edge of variants){
      const key='Test-'+String(i).padStart(2,'0')+'=s'+edge;
      const src=jpg.get('Test-0'+((i-1)%3+1)+'=s'+edge);
      const note=Buffer.from(key);
      const bytes=Buffer.concat([src.subarray(0,2),Buffer.from([255,254,0,note.length+2]),note,src.subarray(2)]);
      keys.push(key);
      jpg.set(key,bytes);
    }
    await openGuest(chrome,files,{name:'scroll-30',width:390,height:844,count:30},async d=>{
      const {p,cx,touch}=d;
      const scroll=async()=>{
        await touch('touchStart',[cx-44,684]);
        for(let j=1;j<=9;j++){
          await touch('touchMove',[cx-44,684-54*j]);
          await delay(30);
        }
        await delay(145);
        await touch('touchEnd');
        await delay(410);
      };
      await scroll();await scroll();
      await p.waitForFunction(()=>scrollY>400);
      assert.equal(await d.layer.count(),0);
      assert.equal(lookups(d).length,0);
      const selected=await p.evaluate(()=>{
        const tiles=Array.from(document.querySelectorAll('div[role=button] img'));
        const choices=tiles.map(el=>{
          const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
          return {id:el.alt.split('.')[0],x,y,loaded:el.complete&&el.naturalWidth>0,
            hit:document.elementFromPoint(x,y)===el,offset:scrollY};
        });
        return choices.filter(c=>c.hit&&c.loaded&&c.y>150&&c.y<innerHeight-100&&Number(c.id.slice(-2))>=4)
          .sort((a,b)=>Math.abs(a.y-innerHeight/2)-Math.abs(b.y-innerHeight/2))[0];
      });
      assert(selected,'no loaded photo after scrolling');
      await d.snap('scroll-grid');
      await p.touchscreen.tap(selected.x,selected.y);
      await d.ready(selected.id);
      d.report.before=await d.surface();
      assertPhoto(d.report.before,selected.id);
      await d.hold(725);
      await waitDownloads(d,1);
      const [file]=await Promise.all(d.saved);
      assert.equal(file.filename,selected.id+'.jpg');
      await d.snap('scroll-download');
      await p.getByRole('dialog').getByRole('button',{name:'Đóng',exact:true}).tap();
      await d.layer.waitFor({state:'hidden'});
      await delay(490);
      const after=await p.evaluate(()=>scrollY);
      d.report.notes={before:selected.offset,after,delta:Math.abs(after-selected.offset),chosen:selected.id,saved:file.filename};
      assert(d.report.notes.delta<=2,'lost position after closing viewer');
    });
  }finally{for(const key of keys)jpg.delete(key);}
}

// A visually clear icon can still have an invisible overlay intercepting taps.
async function checkDownloadAccess(d,phase,control=d.button){
  const inline=phase==='status'||phase==='alert';
  const selector=inline?'[data-photo-layer] + [role="'+phase+'"]':'[data-sonner-toast][data-type="'+phase+'"]';
  await d.p.locator(selector).first().waitFor();
  if(!inline)await d.p.waitForTimeout(480); // Sonner's enter/update transition lasts 400 ms.
  const result=await control.evaluate((button,noticeSelector)=>{
    const notice=document.querySelector(noticeSelector);
    const box=button.getBoundingClientRect(),area=notice.getBoundingClientRect();
    const rect=r=>[r.left,r.top,r.right,r.bottom].map(Math.round);
    const overlaps=r=>area.left<r.right&&area.right>r.left&&area.top<r.bottom&&area.bottom>r.top;
    const hit=(x,y)=>button.contains(document.elementFromPoint(box.left+box.width*x,box.top+box.height*y));
    const toolbar=button.closest('[role="dialog"],.client-bar');
    const covered=[...toolbar.querySelectorAll('button')].filter(el=>{
      const r=el.getBoundingClientRect();
      return !notice.contains(el)&&r.width&&r.height&&overlaps(r);
    }).map(el=>el.getAttribute('aria-label')||el.textContent);
    return {button:rect(box),notice:rect(area),covered,viewport:[innerWidth,innerHeight],
      intact:box.width>=37&&box.height>=37&&box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1,
      reachable:[[.5,.5],[.25,.25],[.75,.75]].every(([x,y])=>hit(x,y)),
      visible:area.top>=0&&area.left>=-1&&area.bottom<=innerHeight+1&&area.right<=innerWidth+1,
      text:notice.innerText};
  },selector);
  d.report[phase]=result;
  await d.snap(d.report.name+'-'+phase);
  assert(result.text.length&&result.visible,'notice must be visible '+JSON.stringify(result));
  assert(result.intact&&!result.covered.length&&result.reachable,'download controls covered during '+phase+' '+JSON.stringify(result));
}

async function stubNoticeTab(d){
  if(d.report.engine==='webkit')await d.p.evaluate(()=>{
    window.open=()=>window.noticeTab={closed:false,location:{},close(){this.closed=true;}};
  });
}

async function noticeAccess(d){
  const desktop=d.report.input==='mouse';
  await stubNoticeTab(d);
  await d.open();await d.ready();
  const press=()=>desktop?d.button.click():d.button.tap();
  await press();
  await checkDownloadAccess(d,'loading');
  await press();
  d.releaseLookup();
  await checkDownloadAccess(d,'error');
  assert.match(d.report.error.text,/thanh toán hợp đồng/);
  assert.deepEqual(lookups(d).map(r=>r.status),[402]);
  assert.equal(d.saved.length,0);
}

async function selectionNotice(d){
  await stubNoticeTab(d);
  const button=d.p.locator('.client-bar button').filter({hasText:/Tải 1 ảnh|Đang tải/});
  await button.tap();
  await checkDownloadAccess(d,'loading',button);
  d.releaseLookup();
  await checkDownloadAccess(d,'error',button);
  assert.deepEqual(lookups(d).map(r=>r.status),[403]);
}

async function noticeRetry(d){
  await stubNoticeTab(d);
  await d.open();await d.ready();
  await d.button.tap();
  await checkDownloadAccess(d,'error');
  await d.button.tap(); // A new request after a failure, while the message is still visible.
  if(d.report.engine==='webkit'){
    await checkDownloadAccess(d,'info');
    assert((await d.p.evaluate(()=>window.noticeTab.location.href)).endsWith('Test-01=s0'));
  }else{
    await checkDownloadAccess(d,'success');
    await waitDownloads(d,1);
  }
  assert.deepEqual(lookups(d).map(r=>r.status),[404,200]);
}

async function rotateDuringDownload(d){
  await stubNoticeTab(d);
  await d.open();await d.ready();await d.button.tap();
  await d.p.locator('[data-sonner-toast][data-type="loading"]').first().waitFor();
  // Chrome on the Android emulator exposes 840 × 308 with the address bar visible.
  await d.p.setViewportSize({width:840,height:308});
  await checkDownloadAccess(d,'loading');
  await d.button.tap();
  d.releaseLookup();
  await checkDownloadAccess(d,'error');
  assert.deepEqual(lookups(d).map(r=>r.status),[403]);
  assert.equal(d.saved.length,0);
}

async function originalNotice(d){
  await d.open();
  const phase=d.report.name==='notice-original-slow'?'status':'alert';
  await checkDownloadAccess(d,phase);
  assert(d.report[phase].notice[3]<d.report[phase].button[1],'inline status must leave space above the download control');
  assert.match(d.report[phase].text,phase==='status'?/Đang tải ảnh gốc/:/Thử lại ảnh gốc/);
}

async function cases(chrome,apple,files){
  await scrollAlbum(chrome,files);
  const android=(options,run)=>openGuest(chrome,files,options,run);
  const native=(options,run=nativeBranch)=>openGuest(apple,files,{...options,ios:true},run);
  const refused={holdLookup:true,unlocked:false};
  await android({...refused,name:'notice-android',width:412,height:760},noticeAccess);
  await native({...refused,name:'notice-iphone',width:390,height:844},noticeAccess);
  await native({...refused,name:'notice-small',width:320,height:568},noticeAccess);
  await android({...refused,name:'notice-landscape',width:667,height:375},noticeAccess);
  await native({...refused,name:'notice-wide',width:844,height:390},noticeAccess);
  await android({...refused,name:'notice-tablet',width:768,height:1024},noticeAccess);
  await android({...refused,name:'notice-1023',width:1023,height:768},noticeAccess);
  await android({...refused,name:'notice-desktop',desktop:true,width:1440,height:900},noticeAccess);
  await android({...refused,name:'notice-selection',cap:'select',selected:true,width:360,height:740},selectionNotice);
  await native({...refused,name:'notice-selection-small',cap:'select',selected:true,width:320,height:568},selectionNotice);
  await android({name:'notice-retry',lookupStatuses:[404],width:412,height:760},noticeRetry);
  await native({name:'notice-retry-ios',lookupStatuses:[404],width:375,height:667},noticeRetry);
  const rotate={...refused,cap:'select',width:412,height:760};
  await android({...rotate,name:'notice-rotate-android'},rotateDuringDownload);
  await native({...rotate,name:'notice-rotate-iphone'},rotateDuringDownload);
  const inset={ios:true,width:390,height:844,homeIndicator:34};
  await android({...inset,name:'notice-original-slow',fullDelay:3200},originalNotice);
  await android({...inset,name:'notice-original-failed',failFull:true},originalNotice);
  await android({name:'android'},regular);
  await android({name:'android-landscape',width:844,height:390},regular);
  await android({name:'android-unsized',unsized:true},regular);
  await android({name:'android-preview-failed',failPreview:true},regular);
  await android({name:'button-twice',downloadDelay:1700},overlap);
  await android({name:'change-while-downloading',downloadDelay:2400},holdWhileChanging);
  await android({name:'buttons-change',downloadDelay:2400},holdWhileChanging);
  await android({name:'reopen-same',downloadDelay:2100},reopen);
  await android({name:'selection-same',cap:'select',selected:true,downloadDelay:2100},reopen);
  await android({name:'temporary-error',failOnce:true},retryCheck);
  await android({name:'cors-failure',cors:false},denied);
  await largeImage(chrome,files);
  await native({name:'webkit'});
  await native({name:'webkit-swipe',width:375,height:812},nativeSwipe);
  await native({name:'webkit-landscape',width:844,height:390});
  await openGuest(chrome,files,{name:'desktop-button',desktop:true,width:1366,height:768,downloadDelay:660},desktopButton);
  await native({name:'webkit-safari-button',holdLookup:true},iosButton);
  await native({name:'webkit-selection',selected:true,cap:'select'},iosButton);
  await native({name:'webkit-denied',unlocked:false,holdLookup:true},iosButton);
  await android({name:'ios-popup-blocked',ios:true},iosButton);
  await android({name:'ios-safari-button',ios:true,holdLookup:true},iosButton);
  await android({name:'ios-tab-original',ios:true,holdLookup:true},realPopup);
  await android({name:'503-then-manual',lookupStatuses:[503,503,503]},retryLimit);
  await android({name:'ios-selection-denied',ios:true,selected:true,cap:'select',unlocked:false},iosButton);
  await android({name:'wrong-size-url',invalidLookup:true},badFile);
  await android({name:'wrong-photo-url',wrongPhoto:true},badFile);
  await android({name:'html-instead-of-image',mime:'text/html',badBody:'<html>not a photo</html>'},badFile);
  await android({name:'empty-file',badBody:''},badFile);
  await android({name:'source-denied',fileStatus:403},badFile);
  await android({name:'after-swipe',width:360,height:800},deliberate);
  await android({name:'grid-only'},grid);
  await native({name:'webkit-grid'},grid);
  await native({name:'webkit-in-app',webview:true,width:375,height:812});
  await native({name:'webkit-view',cap:'view',width:430,height:932});
  await android({name:'ios-ua-touch',ios:true},nativeBranch);
  await android({name:'select-unlocked',width:320,height:640,cap:'select'},regular);
  await android({name:'paid-download',width:412,height:915,unlocked:false,paid:true},regular);
  await android({name:'download-has-password',width:430,height:932,password:true},regular);
  await android({name:'without-drive-id',noFile:true},unavailable);
  await android({name:'select-before-password',cap:'select',password:true},unavailable);
  await android({name:'view-only',cap:'view'},unavailable);
  await android({name:'android-slow',fullDelay:1700,downloadDelay:580},early);
  await android({name:'android-change-before-load',fullDelay:1300},changeBeforeLoad);
  await android({name:'ios-change-before-failure',ios:true,failFull:true,fullDelay:1300},changeBeforeLoad);
  await android({name:'retry-after-404',lookupStatuses:[404]},errorThenRepeat);
  await android({name:'temporary-429',lookupStatuses:[429]},retryCheck);
  await android({name:'android-stale-url',staleUrl:true},wrongOriginal);
  await native({name:'webkit-stale-url',staleUrl:true},wrongOriginal);
  await android({name:'ios-slow',ios:true,fullDelay:1600},early);
  await android({name:'ios-broken-original',ios:true,failFull:true},early);
  await native({name:'webkit-broken-original',width:320,height:640,failFull:true},early);
  await native({name:'webkit-view-broken',cap:'view',failFull:true},early);
  await android({name:'hold-twice',downloadDelay:1700},overlap);
  await android({name:'hold-and-button',downloadDelay:1700},overlap);
  await android({name:'select-locked',cap:'select',unlocked:false},denied);
  await android({name:'download-unpaid',unlocked:false},denied);
}

async function main(){
  fs.mkdirSync(out,{recursive:true});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guest-hold-'));
  let chrome,apple;
  try{
    const files=await bundle(dir);
    await makePhotos();
    chrome=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
    apple=await webkit.launch();
    console.log('Offline guest fixture',new Date().toISOString(),'Chromium',chrome.version(),'WebKit',apple.version());
    await cases(chrome,apple,files);
    if(process.env.GALLERY_HOLD_CASES){
      assert.deepEqual(results.map(r=>r.name).sort(),process.env.GALLERY_HOLD_CASES.split(',').sort(),'unknown or missing cases');
    }
    assert.equal(results.length,new Set(results.map(r=>r.name)).size,'duplicate scenario');
    console.log('Completed',results.length,'guest scenarios.');
  }finally{
    await Promise.all([chrome?.close(),apple?.close()]);
    for(const f of ['entry.tsx','mock.ts','loader.cjs','app.js']){
      const target=path.join(dir,f);
      if(fs.existsSync(target))fs.unlinkSync(target);
    }
    fs.rmdirSync(dir);
    console.log('Closed local browsers and removed temporary bundle',!fs.existsSync(dir));
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
