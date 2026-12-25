"use client";

import { useRef, useState } from "react";
import type { GalleryImage } from "@/types/gallery";
import { Button } from "@/components/ui/button";
import { getResponsiveThumbnailUrl } from "@/components/contracts/gallery/gallery-helpers";

export default function ComparePhotos({ images, view }: { images: GalleryImage[]; view: (index:number)=>void }) {
  const [pair,setPair] = useState<string[]>([]);
  const [side,setSide] = useState(0);
  const [zoom,setZoom] = useState("");
  const modal=useRef<HTMLDialogElement>(null);
  const photos=pair.map(id=>images.find(i=>i.id===id));
  const photo=photos[side];
  if(images.length<2) return null;
  const comparing=pair.length===2 && photos.every(Boolean);
  return <div className="mx-auto max-w-xl px-4">
    <Button variant="secondary" className="w-full" onClick={()=>{
      setPair([]);setSide(0);setZoom("");modal.current?.showModal();
    }}>So sánh hai ảnh</Button>
    <dialog ref={modal} className="fixed inset-0 m-auto h-[96dvh] w-[96vw] max-w-xl overflow-hidden rounded-xl bg-black text-white">
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between px-3 text-sm">
          <span>{comparing?"Chạm ảnh để phóng to hoặc thu nhỏ":pair.length?"Chọn ảnh B":"Chọn ảnh A"}</span>
          <Button unstyled className="min-h-11 px-2" onClick={()=>modal.current?.close()}>Đóng</Button>
        </div>
        {comparing && photo ? <>
          <Button unstyled className="min-h-0 flex-1 overflow-hidden" onClick={e=>{
            const r=e.currentTarget.getBoundingClientRect();
            setZoom(zoom?"":100*(e.clientX-r.left)/r.width+"% "+100*(e.clientY-r.top)/r.height+"%");
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="h-full w-full object-contain" style={{transformOrigin:zoom||"center",transform:zoom?"scale(2.4)":"none"}}
              alt={photo.file_name||"Ảnh"} src={getResponsiveThumbnailUrl(photo.thumbnail_url,photo.image_url,1800)} />
          </Button>
          <div className="flex shrink-0 gap-2 p-2">{photos.map((image,i)=>
            <Button unstyled key={image!.id} aria-pressed={side===i} className={"min-h-11 min-w-0 flex-1 truncate rounded-xl text-sm "+(side===i?"bg-white text-black":"bg-white/15")}
              onClick={()=>setSide(i)}>{i?"B":"A"} · {image!.file_name}</Button>)}</div>
          <Button unstyled className="mb-3 min-h-11 shrink-0" onClick={()=>{
            modal.current?.close(); view(images.indexOf(photo));
          }}>Mở ảnh {side?"B":"A"} để chọn hoặc ghi chú</Button>
        </> : <div className="grid grid-cols-2 gap-2 overflow-y-auto p-2">
          {images.map(image=><Button unstyled key={image.id} className="relative" onClick={()=>{
            setPair(pair.includes(image.id)?[]:[...pair,image.id]);
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt={image.file_name||"Ảnh"} loading="lazy" className="w-full rounded-lg" src={getResponsiveThumbnailUrl(image.thumbnail_url,image.image_url,450)}/>
            {pair.includes(image.id)&&<span className="absolute left-2 top-2 rounded-full bg-white px-3 py-1 text-black">A</span>}
          </Button>)}
        </div>}
      </div>
    </dialog>
  </div>;
}
