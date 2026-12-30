"use client";
import {useDeviceTier} from "@/hooks/use-mobile";
import {createPortal} from "react-dom";
import {useEffect,useState,useRef,type ComponentProps,type PointerEvent} from "react";
import {SlidersHorizontal,Copy,Columns2,CheckCheck,Moon,Sun,X,Maximize,Minimize} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import GalleryImageGrid from "./gallery-image-grid";
import {getResponsiveThumbnailUrl} from "./gallery-helpers";

type Props=ComponentProps<typeof GalleryImageGrid>;
type Range={start:number;original:Set<string>;add:boolean;pointer:number};
export function AdminWorkspace({desktopTools,mobileTools,...props}:Props&{desktopTools?:HTMLElement|null;mobileTools?:HTMLElement|null}){
 const {groups}=props;
 const slot=useDeviceTier()==="desktop"?desktopTools:mobileTools;
 const [ids,mark]=useState(new Set<string>());
 const [bulk,mode]=useState(false);
 const [settings,showSettings]=useState(false);
 useEffect(()=>{if(!settings)return;function dismiss(e:Event){if(!(e.target as Element)?.closest("[data-display-options]"))showSettings(false)}function key(e:KeyboardEvent){if(e.key==="Escape")showSettings(false)}document.addEventListener("pointerdown",dismiss);document.addEventListener("keydown",key);return()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("keydown",key)}},[settings]);
 const [cols,density]=useState(()=>{try{const n=Number(localStorage.getItem("mood.gallery.columns"));if(n>=4&&n<=10&&Number.isInteger(n))return n}catch{}return 9});
 const [night,theme]=useState(false);
 const [focus,expand]=useState(false);
 const [zoom,scale]=useState(1);
 const dialog=useRef<HTMLDialogElement>(null);
 const anchor=useRef<number|null>(null);
 const drag=useRef<Range|null>(null);
 const moved=useRef(false);
 const timer=useRef(0);
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if(e.key!=="Escape"||document.querySelector("dialog[open],[aria-modal=true]"))return;
     if(bulk){mode(false);mark(new Set());anchor.current=null}else expand(false);
   }
   window.addEventListener("keydown",key);
   return ()=>{window.removeEventListener("keydown",key);window.clearTimeout(timer.current)};
 },[bulk]);
 const chosen=groups.filter(g=>ids.has(g.displayImage.id));
 function range(r:Range,end:number){
   const next=new Set(r.original);
   for(const g of groups.slice(Math.min(r.start,end),Math.max(r.start,end)+1)){
     if(r.add)next.add(g.displayImage.id);else next.delete(g.displayImage.id);
   }
   mark(next);
 }
 function toggle(i:number,shift:boolean){
   if(moved.current){moved.current=false;return}
   range({start:shift&&anchor.current!==null?anchor.current:i,original:ids,add:shift||!ids.has(groups[i].displayImage.id),pointer:0},i);
   if(!shift)anchor.current=i;
 }
 function exit(){mark(new Set());mode(false);anchor.current=null}
 function down(e:PointerEvent<HTMLDivElement>){
   moved.current=false;
   if(e.button!==0||e.shiftKey||(e.target as Element).closest("button"))return;
   const tile=(e.target as Element).closest<HTMLElement>("[data-admin-index]");
   if(!tile)return;
   const start=Number(tile.dataset.adminIndex);
   const pointer=e.pointerId;
   function begin(){
     if(!tile?.isConnected)return;
     const r={start,original:ids,add:!ids.has(groups[start].displayImage.id),pointer};
     try{tile.setPointerCapture(pointer)}catch{return}
     drag.current=r;moved.current=true;anchor.current=start;mode(true);range(r,start);
   }
   if(bulk && (e.pointerType!=="touch"||(e.target as Element).closest("[data-range-handle]")))begin();else if(e.pointerType==="touch")timer.current=window.setTimeout(begin,480);
 }
 function end(){window.clearTimeout(timer.current);drag.current=null}
 async function copy(){
   try{await navigator.clipboard.writeText(chosen.map(g=>g.displayImage.file_name).join("\n"));toast.success("Đã sao chép tên ảnh")}
   catch{toast.error("Trình duyệt chưa cho phép sao chép")}
 }
 const tool="inline-flex size-11 items-center justify-center rounded-lg hover:bg-primary/10 aria-pressed:bg-primary/15";
 const actions=<div className="flex items-center text-text-secondary">
   <Button unstyled className={tool} title="Chọn nhiều ảnh" aria-pressed={bulk} onClick={()=>bulk?exit():mode(true)}><CheckCheck size={18}/></Button>
   <div className="relative" data-display-options="">
    <Button unstyled className={tool} title="Hiển thị" aria-expanded={settings} onClick={()=>showSettings(!settings)}><SlidersHorizontal size={17}/></Button>
    {settings&&<div className="mood-gallery-menu absolute right-0 top-full z-40 mt-1 w-48 rounded-xl border border-border bg-bg-card p-2 text-sm shadow-lg lg:left-auto lg:right-0">
      <Button unstyled className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 hover:bg-bg-hover" aria-pressed={night} onClick={()=>{theme(!night);showSettings(false)}}>{night?<Sun size={16}/>:<Moon size={16}/>}{night?"Nền sáng":"Nền tối"}</Button>
      <Button unstyled className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 hover:bg-bg-hover" onClick={()=>{expand(true);showSettings(false)}}><Maximize size={16}/>Tập trung</Button>
      <label className="hidden flex-col gap-2 p-2 lg:flex">Tối đa {cols} cột
        <Input unstyled withBaseStyles={false} aria-label="Số cột tối đa" type="range" min="4" max="10" value={cols} onChange={e=>{density(+e.target.value);try{localStorage.setItem("mood.gallery.columns",e.target.value)}catch{}}}/>
      </label>
    </div>}
   </div>
 </div>;
 return <section data-admin-v5="" data-multiselect={bulk||focus?"true":"false"} className={(night?"bg-neutral-950 text-white ":"bg-bg-base text-text-primary ")+(focus?"fixed inset-0 z-50 overflow-auto":"pb-24")}>
   {slot&&createPortal(actions,slot)}
   {focus&&<Button unstyled className={tool+" fixed right-4 top-4 z-40 bg-bg-card text-text-primary shadow-md"} title="Thoát tập trung" onClick={()=>expand(false)}><Minimize size={18}/></Button>}
   <div style={{touchAction:bulk?"pan-y":"auto"}} onPointerDown={down} onPointerUp={end} onPointerCancel={end}
    onContextMenu={e=>{if(bulk)e.preventDefault()}}
    onPointerMove={e=>{
      const r=drag.current;
      if(!r){if(Math.abs(e.movementY)+Math.abs(e.movementX)>3)window.clearTimeout(timer.current);return}
      if(e.pointerId!==r.pointer)return;
      const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-admin-index]");
      if(tile){
        range(r,Number(tile.dataset.adminIndex));
        if(e.clientY<85||e.clientY>innerHeight-95)tile.scrollIntoView({block:"center"});
      }
    }}>
    <GalleryImageGrid {...props} columns={cols} selection={bulk?{ids,toggle}:undefined}/>
   </div>
   {bulk&&<div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-bg-card px-4 py-1 text-text-primary shadow-xl">
    <span className="whitespace-nowrap text-sm">{chosen.length} ảnh</span>
    <Button unstyled className={tool} title="Sao chép tên ảnh" disabled={!chosen.length} onClick={copy}><Copy size={18}/></Button>
    <Button unstyled className={tool} title="So sánh hai ảnh" disabled={chosen.length!==2} onClick={()=>{scale(1);dialog.current?.showModal()}}><Columns2 size={18}/></Button>
    <Button unstyled className={tool} title="Thoát chọn" onClick={exit}><X size={18}/></Button>
   </div>}
   <dialog ref={dialog} className="fixed inset-0 m-auto h-[96dvh] w-[96vw] rounded-xl bg-black text-white">
     <div className="flex h-full flex-col">
       <header className="flex justify-center gap-3">{[1,2,3].map(n=><Button unstyled className={tool} key={n} aria-pressed={zoom===n} onClick={()=>scale(n)}>{n}×</Button>)}
       <Button unstyled className={tool} title="Đóng" onClick={()=>dialog.current?.close()}><X/></Button></header>
       <div className="grid min-h-0 flex-1 grid-rows-2 gap-2 md:grid-cols-2 md:grid-rows-1">
       {chosen.length===2&&chosen.map(({displayImage:i})=><figure key={i.id} className="relative min-h-0 overflow-auto">
         {/* eslint-disable-next-line @next/next/no-img-element */}
         <img alt={i.file_name||"Ảnh"} className="max-w-none object-contain" style={{width:zoom*100+"%",height:zoom*100+"%"}} src={getResponsiveThumbnailUrl(i.thumbnail_url,i.image_url,1800)}/>
         <figcaption className="absolute left-2 top-2 rounded bg-black/60 px-2 text-xs">{i.file_name}</figcaption>
       </figure>)}
       </div>
     </div>
   </dialog>
 </section>
}
