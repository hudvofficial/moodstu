"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { CircleCheck, CircleHelp, Heart, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

const steps = [[CircleCheck,"Chọn ảnh hậu kỳ","Chạm để chọn ảnh cần chỉnh. Chạm lại để bỏ chọn."],[Heart,"Thả tim","Lưu vào Đã thích để xem lại. Ảnh này chưa tính vào gói."],[MessageSquare,"Ghi chú cho editor","Thêm lời dặn cho từng ảnh trước khi chốt."]] as const;

const shown = new Set<string>();
export function guideSeen(client: string) {
  const key = "mood:gallery:guide:v1:" + client;
  try { return shown.has(key) || localStorage.getItem(key) === "1"; }
  catch { return shown.has(key); }
}

export default function SelectionGuide({bar, client, restricted, onFinish}:{
  bar:RefObject<HTMLDivElement|null>; client:string; restricted:boolean; onFinish:()=>void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [step,setStep] = useState(0);
  const index = restricted ? 1 : step;
  const [Icon,title,description] = steps[index];
  useEffect(()=>{
    const dialog=modal.current;
    const target=bar.current?.querySelectorAll("button")[index];
    if(!dialog || !target)return;
    function position(){
      if(!dialog || !target)return;
      const rect=target.getBoundingClientRect();
      dialog.style.setProperty("--anchor",rect.left+rect.width/2+"px");
      dialog.style.setProperty("--bottom",window.innerHeight-rect.top+24+"px");
    }
    position();
    dialog.showModal();
    const observer=new ResizeObserver(position);
    observer.observe(document.body);
    observer.observe(target);
    window.addEventListener("resize",position);
    const key="mood:gallery:guide:v1:"+client;
    if(!restricted && client){
      shown.add(key);
      try {localStorage.setItem(key,"1")} catch { /* session fallback */ }
    }
    return ()=>{observer.disconnect();window.removeEventListener("resize",position);dialog.close()};
  },[bar,index,client,restricted]);
  return <dialog ref={modal} className="gallery-guide" aria-labelledby="gallery-lesson" onCancel={onFinish}
      onClick={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchEnd={e=>e.stopPropagation()}>
    <section key={step} className="card-base p-4">
      <p className="text-caption font-semibold text-primary">HƯỚNG DẪN{!restricted && " · "+(step+1)+"/3"}</p>
      <h2 id="gallery-lesson" className="my-1 text-lg font-semibold text-text-primary">{title}</h2>
      <p className="text-sm text-text-secondary">{restricted?"Thả tim để xem lại ảnh trong mục Đã thích. Bạn cần mật khẩu Mood cấp để chọn ảnh hoặc ghi chú.":description}</p>
      <div className="mt-3 flex justify-between">
        {!restricted && <Button variant="ghost" onClick={step===2?()=>setStep(1):onFinish}>{step===2?"Quay lại":"Bỏ qua"}</Button>}
        <Button onClick={restricted||step===2?onFinish:()=>setStep(step+1)}>{restricted||step===2?"Đã hiểu":"Tiếp theo"}</Button>
      </div>
    </section>
    <span aria-hidden="true"><Icon size={20}/></span>
  </dialog>;
}

export function GuideHelp({open}:{open:()=>void}){
 return <Button variant="icon" aria-label="Hướng dẫn chọn ảnh" className="bg-bg-card text-primary" onClick={open}><CircleHelp size={20}/></Button>
}
