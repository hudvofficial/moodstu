"use client";

import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Input} from "@/components/ui/input";
import {staffReview,guestReview,type ReviewCommand,type ReviewState} from "@/app/actions/gallery-review";
import type {GalleryProof} from "@/types/gallery-proof";

const labels:Record<string,string>={
 waiting:"Chờ nhận việc",received:"Đã nhận việc",start:"Đang hậu kỳ",proof:"Chờ PO duyệt",
 release:"Chờ khách duyệt",revise:"Cần chỉnh lại",approve:"Khách đã duyệt",
 source:"Đối chiếu nguồn",internal:"Nội bộ",technical:"Kỹ thuật"
};
type Props={proof:GalleryProof;editor?:boolean;archive?:boolean;guest?:{id:string;token:string;url:string}};

export default function ReviewRound({proof,editor=false,guest,archive=false}:Props){
 const [state,set]=useState<ReviewState>();
 const [busy,wait]=useState(false),[error,fail]=useState(""),[text,write]=useState(""),[note,draft]=useState("");
 const [photo,pick]=useState(proof.items[0]?.id||"");
 const [kind,scope]=useState<"internal"|"technical"|"source">(editor?"technical":"internal");
 const batch=proof.batch;
 const {id,url,token}=guest||{};
 useEffect(()=>{
   if(!batch)return;
   let alive=true;
   const request=id?guestReview(batch,{id,url:url||"",token:token||""},{kind:"read"}):staffReview(batch,editor,{kind:"read"});
   request.then(r=>{if(alive){if(r.success)set(r.data);else fail(r.error||"Chưa tải được phiếu")}})
    .catch(()=>{if(alive)fail("Mất kết nối. Vui lòng mở lại phiếu.")});
   return ()=>{alive=false};
 },[batch,editor,id,url,token]);
 async function send(cmd:ReviewCommand){
   if(!batch||busy||!state)return;
   wait(true);fail("");
   try{
     const payload={...cmd,version:state.version};
     const result=guest?await guestReview(batch,guest,payload):await staffReview(batch,editor,payload);
     if(!result.success)throw new Error(result.error);
     set(result.data);
     if(cmd.photo)draft("");else write("");
   }catch(e){fail(e instanceof Error?e.message:"Mất kết nối. Mở lại để kiểm tra kết quả.")}
   finally{wait(false)}
 }
 if(!batch)return null;
 if(!state)return error?<p role="alert">{error}</p>:null;
 const phase=state.phase;
 if(guest&&!state.link)return state.round>0?<p role="status">Studio đang xử lý bản sửa. Bản tiếp theo sẽ hiện tại đây khi sẵn sàng.</p>:null;
 const submit=editor&&phase==="start";
 const review=guest?phase==="release":!editor&&phase==="proof";
 return <section className="space-y-3 rounded-xl border border-border p-3 text-sm">
   {!archive&&<><strong>{labels[phase]}{state.round>0?" · Lần "+state.round:""}</strong>
   {state.link&&<a className="block text-primary underline" href={state.link} target="_blank" rel="noopener noreferrer">Xem bản sửa trên Drive ↗</a>}
   {editor&&phase==="revise"&&<p className="break-words">{state.events.find(e=>e.kind==="revise")?.body}</p>}
   {editor&&(phase==="received"||phase==="revise")&&<Button disabled={busy} onClick={()=>send({kind:"start"})}>{phase==="received"?"Bắt đầu hậu kỳ":"Bắt đầu sửa lại"}</Button>}
   {submit&&<>
     <Input value={text} placeholder="Link tệp hoặc thư mục Google Drive" onChange={e=>write(e.target.value)}/>
     <Button disabled={busy||!text.trim()} onClick={()=>send({kind:"proof",body:text.trim()})}>Gửi PO kiểm tra</Button>
   </>}
   {review&&<>
     {!guest&&<p>Kiểm tra quyền xem của khách trên Drive trước khi gửi. Hệ thống chỉ công bố liên kết trong album.</p>}
     <Button variant="primary" disabled={busy||!!text.trim()} onClick={()=>{
       if(window.confirm(guest?"Duyệt bản sửa này?":"Công bố liên kết này cho khách trong album?"))void send({kind:guest?"approve":"release"})
     }}>{guest?"Duyệt thành phẩm":"Gửi khách duyệt"}</Button>
     <Textarea placeholder="Nội dung cần chỉnh lại" maxLength={1000} value={text} onChange={e=>write(e.target.value)}/>
     <Button variant="secondary" disabled={busy||!text.trim()} onClick={()=>send({kind:"revise",body:text.trim()})}>Yêu cầu chỉnh sửa</Button>
   </>}
   {!guest&&<details className="space-y-2">
     <summary className="cursor-pointer">Ghi chú theo ảnh</summary>
     <div role="group" aria-label="Ảnh ghi chú" className="flex max-h-32 flex-wrap gap-1 overflow-auto">
       {proof.items.map(i=><Button key={i.id} variant={photo===i.id?"primary":"secondary"} aria-pressed={photo===i.id} onClick={()=>{pick(i.id);draft("")}}>{i.name}</Button>)}
     </div>
     <p className="break-words">{proof.items.find(i=>i.id===photo)?.name}</p>
     {!editor&&<div className="flex flex-wrap gap-1">{(["internal","technical",...(phase==="waiting"?["source" as const]:[])] as const).map(k=>
       <Button key={k} variant={kind===k?"primary":"secondary"} onClick={()=>{scope(k);draft("")}}>{labels[k]}</Button>)}</div>}
     <p>{kind==="technical"?"PO và editor được giao":kind==="source"?"Nguồn đã chọn và lý do đối chiếu · Chỉ PO":"Chỉ người có quyền quản lý hợp đồng"}</p>
     <Textarea value={note} maxLength={1000} onChange={e=>draft(e.target.value)} placeholder={kind==="source"?"Tên thư mục, tệp và lý do":"Viết ghi chú"}/>
     <Button disabled={busy||!note.trim()} onClick={()=>send({kind,photo,body:note.trim()})}>Lưu ghi chú</Button>
   </details>}</>}
   {!guest&&<details open={archive} className="space-y-2"><summary className="cursor-pointer">Lịch sử · Bản {proof.edition} ({state.events.length})</summary>
     {state.events.map((e,i)=><div key={i} className="break-words border-t border-border py-2">
       <b>{labels[e.kind]}{e.photo?" · "+proof.items.find(p=>p.id===e.photo)?.name:""}</b>
       <p className="text-xs text-text-secondary">{e.by==="guest"?"Khách":e.by==="po"?"PO":"Editor"} {e.actor?.slice(0,8)} · {new Date(e.time).toLocaleString("vi-VN")}</p>
       <p className="whitespace-pre-wrap">{e.body}</p>
     </div>)}
   </details>}
   {error&&<p role="alert">{error}</p>}
 </section>
}
