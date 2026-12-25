"use client";

import ReviewRound from "./review-round";
import { SheetDialog } from "@/components/ui/compact-dialog";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getComments } from "@/app/actions/gallery-reaction-actions";
import { Button } from "@/components/ui/button";
import { customerProof } from "@/app/actions/gallery-proof-actions";
import type { GalleryProof, ProofCommand } from "@/types/gallery-proof";

interface Props {
  id: string;
  url: string;
  token: string;
  replacement?: string;
  close: (locked?: boolean) => void;
  updated: (revision:number)=>void;
}

export default function ProofReview({ id, url, token, replacement, close, updated }: Props) {
  const [proof, setProof] = useState<GalleryProof>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [editor,setEditor]=useState("");
  const [note,setNote]=useState("");
  const [author,setAuthor]=useState("");
  const [confirm, setConfirm] = useState(false);
  const request = useRef("");
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = panel.current;
    el?.showModal();
    let live = true;
    customerProof(id,url,token,{action:"review"}).then(result => {
      if (live) {
        setProof(result.proof);
        setError(result.error || "");
      }
    }).catch(() => { if(live) setError("Mất kết nối. Hãy mở lại danh sách."); })
      .finally(() => { if(live) setBusy(false); });
    return () => { live = false; el?.close(); };
  }, [id,url,token]);

  async function editNote(image:string){
    setBusy(true);
    try{
      const client=localStorage.getItem("mood_client_id");
      if(!client)throw new Error();
      const comments=await getComments(image,url,token,client);
      const own=comments.find(c=>c.is_mine);
      setAuthor(own?.author_name||localStorage.getItem("mood_client_name")||"");
      setNote(own?.content||"");
      setEditor(image);
      setConfirm(false);
    }catch{setError("Chưa mở được ghi chú. Vui lòng kiểm tra kết nối.");}
    finally{setBusy(false);}
  }

  async function send(command: ProofCommand) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await customerProof(id,url,token,command);
      if (!result.proof) {
        setError(result.error || "Chưa thể xác nhận.");
      } else if (command.action === "select" || command.action === "note") {
        updated(result.proof.revision);
        setEditor("");
        setConfirm(false);
        const refreshed=await customerProof(id,url,token,{action:"review"});
        if(!refreshed.proof) setError(refreshed.error || "Cần xem lại danh sách");
        else setProof(refreshed.proof);
      } else if (command.action === "swap") {
        window.location.reload();
      } else {
        setProof(result.proof);
        setConfirm(false);
        panel.current?.scrollTo(0,0);
      }
    } catch {
      setError("Kết nối gián đoạn. Kiểm tra kết quả trước khi gửi lại.");
    } finally { setBusy(false); }
  }

  const sent = !!proof?.sent;
  const swapping = replacement && !sent;
  const count = proof?.items.length ?? 0;
  return <SheetDialog ref={panel} onCancel={e => { e.preventDefault(); if(!busy) close(sent); }}
    aria-label="Danh sách hậu kỳ" data-client-review={sent?"receipt":"draft"}>
    <header className="sticky top-0 flex items-center justify-between bg-bg-card p-4">
      <h2 className="text-lg font-semibold">{sent ? "Đã gửi studio" : swapping ? "Chọn ảnh cần thay" : "Xem lại trước khi gửi"}</h2>
      <Button variant="ghost" className="min-h-11 px-2" disabled={busy} onClick={() => close(sent)}>Đóng</Button>
    </header>
    <div className="client-list space-y-3 px-4 text-sm">
      {proof && <>
        <p className="rounded-xl bg-bg-subtle p-3">{count}/{proof.limit} ảnh · {proof.items.filter(i=>i.notes.length).length} ảnh có lời dặn</p>
        {proof.batch&&proof.assigned&&!proof.requested&&<ReviewRound key={proof.batch} proof={proof} guest={{id,url,token}}/>}
        {proof.sent && <div className="client-receipt" role="status"><b>{count} ảnh đã được gửi đến studio.</b><span>{new Date(proof.sent).toLocaleString("vi-VN",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit",year:"numeric"})} · Bản {proof.edition}</span><p>{proof.assigned?"Đã phân công":"Chờ studio kiểm tra"}. Cảm ơn bạn đã chọn những khoảnh khắc yêu thích.</p></div>}
        {!!proof.outside?.length && <p>Ghi chú trên ảnh chưa chọn sẽ không gửi · {proof.outside.join(", ")}</p>}
        {swapping && <p>Ảnh mới sẽ thay đúng một ảnh bên dưới. Lời dặn vẫn gắn với ảnh cũ.</p>}
        {proof.items.map(item => <div className="flex gap-3 border-b border-current/10 py-2" key={item.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Drive preview already sized by the gallery */}
          {item.thumb && <img className="h-24 w-16 rounded-lg object-contain" alt={item.name} src={item.thumb} loading="lazy" />}
          <div className="min-w-0 break-words"><strong>{item.name}</strong>
            {item.notes.map((note,index)=><p className="whitespace-pre-line" key={index}>{note}</p>)}
            {!sent && !swapping && !confirm && (editor===item.id ? <div className="space-y-2">
              <Input label="Tên của bạn" maxLength={50} value={author} onChange={e=>setAuthor(e.target.value)}/>
              <Textarea unstyled aria-label="Lời dặn cho editor" className="w-full rounded-lg border p-2 text-base" value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/>
              <Button variant="primary" className="w-full" disabled={busy||!author.trim()} onClick={()=>{
                const client=localStorage.getItem("mood_client_id");
                if(client)void send({action:"note",image:item.id,revision:proof.revision,client,author,content:note});
              }}>Lưu lời dặn</Button>
              <Button variant="ghost" disabled={busy} className="min-h-11" onClick={()=>setEditor("")}>Hủy</Button>
            </div> : !editor && <div className="flex flex-wrap gap-3">
              <Button variant="ghost" className="min-h-11 text-primary" disabled={busy} onClick={()=>editNote(item.id)}>Ghi chú</Button>
              <Button variant="ghost" className="min-h-11 text-text-secondary" disabled={busy}
                onClick={()=>send({action:"select",image:item.id,revision:proof.revision,selected:false})}>Bỏ chọn</Button>
            </div>)}
            {swapping && <Button variant="ghost" disabled={busy} className="min-h-11 text-primary"
              onClick={()=>send({action:"swap",revision:proof.revision,out:item.id,in:replacement})}>Thay ảnh này</Button>}
          </div>
        </div>)}
      </>}
    </div>
    <footer className="sticky bottom-0 space-y-2 bg-bg-card p-4 text-sm">
      {busy && <p role="status">Đang kiểm tra danh sách…</p>}
      {error ? <><p role="alert">{error}</p><Button variant="primary" className="w-full" disabled={busy}
        onClick={()=>send({action:"review"})}>Kiểm tra kết quả</Button></> :
        proof && !swapping && (proof.batch ?
        proof.requested ? <p>Đã yêu cầu studio mở lại danh sách.</p> :
        <Button variant="primary" disabled={busy} className="w-full" onClick={()=>send({action:"request_change",batch:proof.batch!})}>Yêu cầu đổi ảnh</Button>
        : confirm ? <>
          <p>{count < proof.limit && "Bạn còn " + (proof.limit-count) + " ảnh trong gói. "}Sau khi gửi, cần studio mở lại để đổi ảnh.</p>
          <Button variant="primary" disabled={busy} className="w-full" onClick={()=>{
            request.current ||= crypto.randomUUID();
            void send({action:"submit",draft:proof,request:request.current});
          }}>Xác nhận gửi studio</Button>
          <Button variant="ghost" className="min-h-11 w-full" disabled={busy} onClick={()=>setConfirm(false)}>Quay lại</Button>
        </> : <Button variant="primary" className="w-full" disabled={busy || !!editor || !count || count>proof.limit} onClick={()=>setConfirm(true)}>Chốt và gửi {count} ảnh</Button>)}
    </footer>
  </SheetDialog>;
}
