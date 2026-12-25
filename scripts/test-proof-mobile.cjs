// Isolated browser harness. Compile the actual components with local substitutes for server actions.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const webpack=require('webpack'),{chromium}=require('playwright');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mood-proof-')),root=process.cwd();
const bridge=require("./proof-browser-db.cjs");
const database=process.argv[2];
if(database&&!/^mood-proof-[a-f0-9]{32}$/.test(database)) throw Error('Only the isolated test container is allowed');
const write=(name,s)=>fs.writeFileSync(path.join(dir,name),s);
write('loader.cjs',`const ts=require(${JSON.stringify(require.resolve("typescript"))});
module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText}`);
write('entry.tsx',`import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {AdminWorkspace} from '@/components/contracts/gallery/admin-workspace';
import Viewer from '@/components/contracts/gallery/gallery-lightbox';
import GalleryToolbar from '@/components/contracts/gallery/gallery-toolbar';
import {TabsFilter} from '@/components/ui/tabs-filter';
import {ThumbnailIcon} from '@/components/ui/thumbnail-icon';
import {AlbumSlugInput} from '@/components/ui/album-slug-input';
import GalleryImageList from '@/components/contracts/gallery/gallery-image-list';
function Responsive(){
 return <div data-responsive="" style={{padding:24}}>
 {[[ "Được chọn","Yêu thích","Có ghi chú","Danh sách tổng"],["Copy tại Local","Google Drive","Export Pack"]].map(labels=>
 <TabsFilter key={labels[0]} fitPanel variant="pills" tabs={labels.map(label=>({label,value:label}))} activeTab={labels[0]} onChange={()=>{}}/>)}
 <AlbumSlugInput value="mot-ten-album-rat-dai-de-kiem-tra" onChange={()=>{}}/>
 <GalleryImageList groups={photos.map(p=>({images:[p],fileGroup:p.id,displayImage:p}))} onToggleStar={()=>{}} onImageClick={()=>{}}/>
 {[72,80,119,120,159,160,219,220].map(w=><div className="mood-thumbnail" key={w} style={{width:w}} data-width={w}>
 {["star","heart","note","selected","bulk"].map(kind=><ThumbnailIcon kind={kind} key={kind}/>)}</div>)}
 </div>
}
function Admin(){
 const [album,change]=useState("inactive");
 const [i,set]=useState(null);
 const [slot,bind]=useState(null);
 const [mobile,bindMobile]=useState(null);
 return <><GalleryToolbar galleryTitle="dr-sen-lan" contractId="test" breadcrumbItems={[]} desktopTools={bind} mobileTools={bindMobile}
 galleries={[{id:'inactive',title:'dr-sen-lan',imageCount:144},{id:'next',title:'Ngày cưới Final',imageCount:294}]} activeGalleryId={album} onSetActiveGalleryId={change} onSetFileFilter={()=>{}}
 galleryStatus="draft" images={photos} groupedImages={[]} totalImageCount={144} albums={[]} selectedCount={12} starredCount={2} totalHearts={3} commentCount={11} viewMode="grid" activeFilter="all" fileFilter="all" sortBy="manual" rawCount={0} jpgCount={4} selectedDownloadFiles={[]} allDownloadFiles={[]}/>
 <AdminWorkspace desktopTools={slot} mobileTools={mobile} onToggleStar={()=>{}} groups={photos.map(p=>({images:[p],fileGroup:p.id,displayImage:p}))} onImageClick={set}/>{i!==null&&<Viewer images={photos} initialIdx={i} onClose={()=>set(null)}/>}</>
}
import Album from '@/components/gallery/public-gallery-client';
import {photos} from './mock';
import Panel from '@/components/contracts/gallery/proof-panel';
createRoot(document.getElementById("root")).render(location.search==="?responsive"?<Responsive/>:location.pathname==="/admin"?<Admin/>:<><Album gallery={{id:"demo",title:"Ảnh gia đình",needsPassword:!!location.search,accessToken:location.search?btoa(JSON.stringify({capability:"view"})):"mock",access_url:"test",capability:"select",status:"shared",selection_limit:2,proofing_enabled:true,imageCount:4,gallery_images:photos}}/><Panel gallery="demo"/><Panel task="task"/></>);`);
write('mock.ts',`export const photos=[1,2,3,4].map(i=>({id:'p'+i,file_name:'Family-'+i+'.jpg',file_group:'a'+i,thumbnail_url:'/photo.svg',image_url:'/photo.svg',width:400,height:600,is_selected:false}));
const hearts=JSON.parse(sessionStorage.getItem("fixture-hearts")||"{}"),notes={};let receipt;
const sql=window.runProof;

export const getPublicGalleryStats=async()=>({selectedCount:photos.filter(x=>x.is_selected).length,imageCount:4});
export const getPublicGalleryImagesPaginated=async()=>({success:true,data:{images:photos.map(x=>({...x})),hasMore:false}});
export const getClientReactions=async()=>({...hearts}),getReactionCounts=async()=>({}),getGalleryComments=async()=>({}),getComments=async id=>notes[id]?[{id:"note",content:notes[id],is_mine:true}]:[];
export const getPublicSelectedImages=async()=>photos.filter(i=>i.is_selected),getPublicSelectedImagesFull=getPublicSelectedImages;
export const getLikedPhotos=async()=>photos.filter(x=>hearts[x.id]?.heart);
export const toggleReaction=async(id)=>{hearts[id]={heart:!hearts[id]?.heart};sessionStorage.setItem("fixture-hearts",JSON.stringify(hearts));return {success:true}};
export const toggleImageSelection=async(id,select)=>{photos.find(x=>x.id===id).is_selected=select;return {success:true,newSelectedCount:(await getPublicGalleryStats()).selectedCount}};
export const customerProof=async(id,url,token,cmd)=>{
if(sql){
 const proof=await sql({...cmd,image:cmd.image?.startsWith("p")?cmd.image:undefined,rawImage:cmd.image});
 if(cmd.action==='select')await toggleImageSelection(cmd.image,cmd.selected);
 if(cmd.action==='note')notes[cmd.image]=cmd.content;
 return {proof};
}
if(cmd.action==='note'){notes[cmd.image]=cmd.content;return {proof:{revision:cmd.revision+1}}}
if(cmd.action==='select'){
 const result=await toggleImageSelection(cmd.image,cmd.selected);
 return {proof:{count:result.newSelectedCount,revision:cmd.revision+1}};
}
const draft={limit:2,items:(await getPublicSelectedImages()).map(i=>({id:i.id,name:i.file_name,notes:notes[i.id]?[notes[i.id]]:[],thumb:'/photo.svg'}))};
if(cmd.action==='submit')receipt={...draft,edition:1,batch:"demo01",sent:new Date().toISOString()};
if(cmd.action==='request_change')receipt.requested=true;
return {proof:receipt||draft}};
export const guestReview=async(batch,album,cmd)=>({success:true,data:sql?await window.runReview({batch,cmd,role:'guest'}):{phase:'waiting',events:[]}});
export const staffReview=async(batch,editor,cmd)=>({success:true,data:sql?await window.runReview({batch,cmd,role:editor?'editor':'po'}):{phase:'waiting',events:[]}});
export const inspectProofDrive=async()=>({success:true,data:[]});
export const prepareProofDrive=async()=>({success:false});
let assigned=false,received=false;
export const galleryHandoffState=async id=>({success:true,data:id==='next'?{label:'Giao hậu kỳ',setup:false,urgent:true,count:1}:{label:'Thiết lập chọn ảnh',setup:true,count:0,urgent:false}});
export const manageProof=async(id,cmd)=>{
 if(id==='next')return {success:true,data:{enabled:true,locked:true,receipt:{items:[{id:'p1',name:'A.jpg',drive:'source',thumb:'/photo.svg',notes:[]}],batch:'demo02',edition:1},tasks:[{id:'existing',label:'Editor · 30/12'}]}};
 if(id==='inactive')return {success:true,data:{enabled:false}};
 if(sql){
 const data=await sql(cmd);
 return {success:true,data:{enabled:true,locked:data.locked,receipt:data.batch?.receipt,task:data.batch?.task_id,tasks:[{id:'task',label:'Lan'}]}};
 }
 if(cmd.action==='publish')assigned=true;
 return {success:true,data:{enabled:true,locked:true,receipt,task:assigned?'task':null,tasks:[{id:'task',label:'Lan'}]}};
};
export const editorProof=async(task,ack)=>{
 if(sql){
 const b=(await sql({action:'editor',ack})).batch;
 return {success:true,data:b?.task_id?[{proof:b.receipt,received:!!b.acknowledged_at}]:[]};
 }
 if(ack)received=true;
 return {success:true,data:assigned?[{proof:receipt,received}]:[]};
};
export const getPublicGalleryWithAccess=async()=>({success:false}),verifyGalleryPassword=async(_,pass)=>pass==="test-pass"?{success:true,data:{accessToken:btoa(JSON.stringify({capability:"select"}))}}:{success:false,error:"Mật khẩu không đúng."},getPublicNotedImages=async()=>[],upsertComment=async()=>({success:true});`);
(async()=>{
const css=await require('postcss')([require('@tailwindcss/postcss')()]).process(fs.readFileSync('app/globals.css','utf8'),{from:path.resolve('app/globals.css')});
await new Promise((resolve,reject)=>webpack({mode:'development',devtool:false,entry:path.join(dir,'entry.tsx'),output:{publicPath:'/',path:dir,filename:'app.js'},
resolve:{alias:{'@':root},extensions:['.tsx','.ts','.js','.mjs'],modules:[path.join(root,'node_modules'),'node_modules']},
module:{rules:[{test:/\.tsx?$/,loader:path.join(dir,'loader.cjs')}]},
plugins:[new webpack.DefinePlugin({'process.env':'{}'}),new webpack.NormalModuleReplacementPlugin(/^@\/app\/actions\//,path.join(dir,'mock.ts'))]},(e,stats)=>e||stats.hasErrors()?reject(e||Error(stats.toString({all:false,errors:true}))):resolve()));
const browser=await chromium.launch();
try{
for(const width of [1440,391,320,390,430,768,1023,-320,-390]){
const secured=width<0;
const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:Math.abs(width),height:820}});
p.setDefaultTimeout(database?20000:5000);
const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
if(database)await bridge(p,database);
await p.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>'}):r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#a3abbb"/></svg>'}));
const admin=width===1440||width===391;
await p.goto('http://localhost/'+(admin?'admin':'')+(secured?'?protected':''));await p.addStyleTag({content:css.css});await p.addScriptTag({path:path.join(dir,'app.js')});
if(admin){
 for(const w of width===391?[320,375,390,391,430,768]:[1024,1280,1440]){
   await p.setViewportSize({width:w,height:820});
   await p.getByRole('button',{name:'Tác vụ',exact:true}).waitFor();
   const star=p.locator('[data-admin-index] button [data-thumb-icon="star"]').first();
   await star.waitFor({state:'attached'});
   assert(await star.evaluate(el=>el.closest("button").offsetWidth>=44&&el.closest("button").offsetHeight>=44));
   const stats=p.locator('.mood-gallery-stats');
   await stats.waitFor();
   await stats.evaluate(row=>document.fonts.ready.then(()=>true));
   const fit=await stats.evaluate(row=>{
     const buttons=Array.from(row.querySelectorAll('button'));
     const ok=buttons.every(button=>{
       const bounds=button.getBoundingClientRect(),icon=button.querySelector('svg').getBoundingClientRect();
       const range=document.createRange();range.selectNodeContents(button.lastChild);
       const original=button.lastChild.textContent;
       try{
         return icon.left-bounds.left>=5.9 && bounds.height>=44 && [original,'999','1,2K','12,5K','999K'].every(value=>{
           button.lastChild.textContent=value;
           range.selectNodeContents(button.lastChild);
           const number=range.getBoundingClientRect();
           return button.getBoundingClientRect().right-number.right>=5.9 && number.width>0;
         });
       }finally{button.lastChild.textContent=original}
     });
     return ok&&buttons.length===5&&row.scrollWidth<=row.clientWidth+1;
   });
   assert(fit,'Gallery stats padding and fit at '+w);
   await p.screenshot({path:path.join(dir,'toolbar-'+w+'.png')});
   assert(await p.locator('[data-admin-v9]').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await p.getByRole('button',{name:'Tác vụ',exact:true}).click();
   await p.getByRole('button',{name:'Thiết lập chọn ảnh',exact:true}).click();
   const ticket=p.locator('dialog.proof-sheet[open]');
   const enable=ticket.getByRole('button',{name:'Bật chốt ảnh'});
   await enable.waitFor();
   const box=await ticket.boundingBox(),cta=await enable.boundingBox();
   assert(box.y+box.height-cta.y-cta.height>=18&&cta.x-box.x>=18);
   assert(box.width<=370&&box.width<=w-30);
   assert(await ticket.evaluate(node=>Array.from(node.querySelectorAll('.proof-content,fieldset')).every(x=>x.scrollWidth<=x.clientWidth+1)));
   await p.screenshot({path:path.join(dir,'proof-'+w+'.png')});
   await ticket.getByRole('button',{name:'Đóng'}).click();
 }
 await p.setViewportSize({width,height:820});
 await p.getByRole('button',{name:/Ngày cưới Final/}).click();
 await p.getByRole('button',{name:'Giao hậu kỳ',exact:true}).click();
 await p.getByText('Đã khớp toàn bộ ảnh trên Drive').waitFor();
 assert(await p.getByRole('button',{name:'Giao việc',exact:true}).isEnabled());
 await p.locator('dialog[open]').getByRole('button',{name:'Đóng'}).click();
 const tile=p.locator('[data-admin-index]');
 await tile.first().click();
 const zoomMenu=p.getByLabel('Tùy chọn thu phóng');
 const preset=p.getByRole('button',{name:'200%',exact:true});
 assert(!await preset.isVisible());
 await zoomMenu.click();
 const keep=p.getByRole('button',{name:'Giữ tỷ lệ khi đổi ảnh'});
 await keep.click();
 assert.equal(await keep.getAttribute('aria-pressed'),'true');
 await keep.click();
 await preset.click();
 assert(!await preset.isVisible());
 const layer=p.locator('[role=dialog] img[alt="Family-1.jpg"]').first();
 await layer.waitFor();
 assert(await layer.evaluate(el=>el.parentElement.style.transform.includes('scale(')));
 const badge=p.locator('[role=dialog] span').filter({hasText:/^200%$/});
 await badge.waitFor({state:'visible',timeout:1500});
 await badge.waitFor({state:'hidden',timeout:1800});
 await zoomMenu.click();
 await p.keyboard.press('Escape');
 assert(!await preset.isVisible());
 await zoomMenu.click();
 await p.getByRole('button',{name:'Vừa màn hình'}).click();
 await p.keyboard.press('Escape');
 await p.getByTitle('Hiển thị',{exact:true}).click();
 await p.getByText('Tập trung',{exact:true}).click();
 await p.getByTitle('Thoát tập trung').click();
 await p.getByTitle('Chọn nhiều ảnh',{exact:true}).click();
 if(width<500)assert(!await p.locator('[data-gallery-cta]').isVisible());
 if(width<500){await tile.nth(0).tap();await tile.nth(1).tap()}else{await tile.nth(0).click();await tile.nth(1).click()}
 await p.getByTitle('So sánh hai ảnh').click();
 assert.equal(await p.locator('dialog[open] figure').count(),2);
 await p.keyboard.press('Escape');
 await p.getByTitle('Thoát chọn').click();
 await p.goto('http://localhost/?responsive');await p.addStyleTag({content:css.css});await p.addScriptTag({path:path.join(dir,'app.js')});
 await p.locator('[data-responsive]').waitFor();
 for(const w of width===391?[320,390,430]:[1440]){
   await p.setViewportSize({width:w,height:820});
   const issues=await p.locator('[data-responsive]').evaluate(root=>{
     const failures=[];
     for(const el of root.querySelectorAll('[data-width] [data-thumb-icon]')){
       const width=Number(el.parentElement.dataset.width),n=width<80?0:width<120?1:width<160?2:width<220?3:4;
       if(el.offsetWidth!==16+n*4||el.querySelector('svg').getBoundingClientRect().width!==10+n*2)failures.push([width,el.offsetWidth,el.dataset.thumbIcon]);
     }
     for(const el of root.querySelectorAll('[role=button],button,input')){
       const b=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
       if(b.right>parent.right+1||b.right>innerWidth||el.tagName!=='INPUT'&&el.scrollWidth>el.clientWidth+1)failures.push([el.innerText,b.right,parent.right]);
     }
     return failures;
   });
   assert.deepEqual(issues,[],'responsive '+w+': '+JSON.stringify(issues));
   await p.screenshot({path:path.join(dir,'responsive-'+w+'.png')});
 }
 assert.deepEqual(errors,[]);console.log('Admin V9.1 OK',width);await p.close();continue;
}

const click=s=>p.getByText(s,{exact:true}).first().tap();
try {
await p.getByText("Đã thích",{exact:true}).waitFor();
if(secured){
 await p.locator('[title="Yêu thích"]').first().tap()
 assert.equal(await p.locator('.client-auth').count(),0)
 await p.locator('[title="Chọn hậu kỳ"]').first().tap()
 const field=p.locator('.client-auth input')
 await field.fill('wrong')
 await p.getByLabel('Hiện mật khẩu').tap()
 assert.equal(await field.getAttribute('type'),'text')
 await click('Xác nhận')
 await p.getByText('Mật khẩu không đúng.').waitFor()
 assert.equal(await p.locator('[title="Bỏ chọn"]').count(),0)
 assert.ok((await p.locator('dialog[open]').boundingBox()).width<=301)
 await p.screenshot({path:path.join(dir,Math.abs(width)+'-pass.png')})
 await field.fill('test-pass')
 await click('Xác nhận')
 await p.getByText('Đã chọn 1/2 ảnh').waitFor()
 await click('Bỏ qua')
 assert.deepEqual(errors,[])
 console.log(Math.abs(width),'PASS password and resume')
 await p.close()
 continue
}
await p.screenshot({path:path.join(dir,width+'-open.png')});

await p.locator('[title="Yêu thích"]').nth(0).tap();
await p.locator('[title="Yêu thích"]').last().tap();
await click('Đã thích');
await p.getByText('So sánh hai ảnh').waitFor();
await p.reload();await p.addStyleTag({content:css.css});await p.addScriptTag({path:path.join(dir,'app.js')});
await click('So sánh hai ảnh');
await p.locator('dialog[open] img').first().tap();await p.locator('dialog[open] img').last().tap();
await p.getByText(/B · Family/).tap();await p.locator('dialog[open]').getByRole('button',{name:'Đóng',exact:true}).tap();
await click('Tất cả');
await p.locator('[title="Chọn hậu kỳ"]').first().tap();
await p.getByText('Đã chọn 1/2 ảnh').waitFor();
await p.locator('[title="Chọn hậu kỳ"]').last().tap();
await p.getByText('Đã chọn 2/2 ảnh').waitFor();
await p.locator('[title="Bỏ chọn"]').first().locator('..').tap();
await click('Bỏ qua');
const layer=p.locator('[data-photo-layer]');
const cdp=await p.context().newCDPSession(p);
const cx=width/2,cy=410;
const send=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
const swipe=async(x,y,finish='touchEnd')=>{
 await send('touchStart',[cx,cy]);
 // Simulate a finger trajectory over several frames, not an instantaneous fling.
 for(let i=1;i<=6;i++){
   await p.waitForTimeout(20);
   await send('touchMove',[cx+x*i/6,cy+y*i/6]);
 }
 await p.waitForTimeout(80);
 await send(finish);
};
const matrix=()=>layer.evaluate(el=>{const m=new DOMMatrix(getComputedStyle(el).transform);return [m.a,m.e,m.f]});
const double=async()=>{await p.touchscreen.tap(cx,cy);await p.touchscreen.tap(cx,cy)};
const pic=layer.locator('img').first();
await pic.evaluate(i=>i.decode());
const first=await pic.getAttribute('alt');
await double();assert.equal((await matrix())[0],2.5);
await swipe(-95,110);assert.equal(await pic.getAttribute('alt'),first);assert.ok((await matrix())[1]<0);
await double();assert.deepEqual(await matrix(),[1,0,0]);
await send('touchStart',[cx-20,cy],[cx+20,cy]);
await send('touchMove',[cx-120,cy],[cx+120,cy]);await send('touchEnd');
assert.equal((await matrix())[0],4);
await p.keyboard.press('Escape');assert.deepEqual(await matrix(),[1,0,0]);
await swipe(0,140,'touchCancel');assert.deepEqual(await matrix(),[1,0,0]);
await p.touchscreen.tap(cx,cy);await p.getByLabel('Thêm ghi chú').waitFor({state:'hidden'});
await p.touchscreen.tap(cx,cy);await p.getByLabel('Thêm ghi chú').waitFor();
await swipe(-90,5);await p.waitForFunction(name=>document.querySelector('[data-photo-layer] img')?.alt!==name,first);
await swipe(90,0);await p.waitForFunction(name=>document.querySelector('[data-photo-layer] img')?.alt===name,first);
await swipe(0,110);await layer.waitFor({state:'hidden'});
// Allow Chromium to finish its synthetic fling before a new tap.
await p.waitForTimeout(350);
await p.locator('[title="Bỏ chọn"]').first().locator('..').tap();
await layer.waitFor();assert.deepEqual(await matrix(),[1,0,0]);
console.log(width,'PASS touch gestures');
await p.getByLabel('Thêm ghi chú').tap();
await p.getByPlaceholder('Vd: Minh Anh').fill('Lan');
await p.getByLabel('Nội dung ghi chú').fill('Giữ nụ cười tự nhiên');
await click('Lưu ghi chú');
await p.getByLabel('Nội dung ghi chú').waitFor({state:'hidden'});
await p.keyboard.press('Escape');
await click('Xem lại');await p.locator('dialog[open]').getByText('Giữ nụ cười tự nhiên').waitFor();await p.locator('dialog[open]').getByText('Ghi chú',{exact:true}).first().tap();
await p.locator('dialog[open] input').fill("Lan");
await p.getByLabel("Lời dặn cho editor").fill("Giữ nụ cười tự nhiên của bé");
await click("Lưu lời dặn");
await p.locator('dialog[open]').getByText('Giữ nụ cười tự nhiên của bé',{exact:true}).waitFor();
await click('Chốt và gửi 2 ảnh');await click('Xác nhận gửi studio');
await p.getByText('Đã gửi studio',{exact:true}).waitFor();
assert.equal(await p.locator('dialog[open] img').count(),2);

await p.locator('dialog[open]').getByRole('button',{name:'Đóng',exact:true}).tap();
await p.getByRole('button',{name:'Phiếu hậu kỳ',exact:true}).first().evaluate(el=>el.click());
await p.locator('dialog[open] input[type=checkbox]').first().check();
await p.locator('dialog[open] input[type=checkbox]').last().check();
await click('Giao việc');await p.getByText('Đã giao việc',{exact:true}).waitFor();
await p.locator('dialog[open]').getByRole('button',{name:'Đóng',exact:true}).tap();
await p.getByRole('button',{name:'Phiếu hậu kỳ',exact:true}).last().evaluate(el=>el.click());
await p.locator('dialog[open]').getByText('Giữ nụ cười tự nhiên').waitFor();await click('Xác nhận nhận việc');await p.getByText('Đã nhận phiếu',{exact:false}).waitFor();
if(database&&width===390){
 await click('Bắt đầu hậu kỳ');
 await p.getByPlaceholder('Link tệp hoặc thư mục Google Drive').fill('https://drive.google.com/drive/folders/TEST');
 await click('Gửi PO kiểm tra');
 await p.getByText('Chờ PO duyệt · Lần 1',{exact:true}).waitFor();
 await p.locator('dialog[open]').getByRole('button',{name:'Đóng',exact:true}).tap();
 await p.getByRole('button',{name:'Phiếu hậu kỳ',exact:true}).first().evaluate(el=>el.click());
 p.once('dialog',d=>d.accept());
 await click('Gửi khách duyệt');
 await p.getByText('Chờ khách duyệt · Lần 1',{exact:true}).waitFor();
}
await p.locator('dialog[open]').getByRole('button',{name:'Đóng',exact:true}).tap();
await click('Biên nhận');
if(database&&width===390){
 await p.getByPlaceholder('Nội dung cần chỉnh lại').fill('Chỉnh sáng');
 await click('Yêu cầu chỉnh sửa');
 await p.getByPlaceholder('Nội dung cần chỉnh lại').waitFor({state:'detached'});
 console.log('PASS editor, PO, client revision');
}
await click('Yêu cầu đổi ảnh');await p.getByText('Đã yêu cầu studio mở lại danh sách.').waitFor();
assert.deepEqual(errors,[]);console.log(width,'PASS',database?'PostgreSQL RPC':'fixture');
} catch(e){console.log(await p.locator('body').innerText());await p.screenshot({path:path.join(dir,'error.png')});throw e}
await p.close();
}}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>console.log(dir));
