"use client";

import ReviewRound from "@/components/gallery/review-round";
import { ClipboardCheck, X } from "lucide-react";
import { SheetDialog } from "@/components/ui/compact-dialog";
import { useRef,useState } from "react";
import { prepareProofDrive } from "@/app/actions/gallery-proof-drive";
import { reconcileProof } from "@/lib/gallery/proof-sources";
import { scanDirectoryForFiles, isFileSystemAccessSupported } from "@/lib/utils/local-file-system";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { manageProof, editorProof } from "@/app/actions/gallery-proof-staff";
import type { GalleryProof } from "@/types/gallery-proof";


function Files({proof,check,checked,previous}:{proof:GalleryProof;check?:(id:string)=>void;checked?:string[];previous?:GalleryProof}) {
  const removed=previous?.items.filter(i=>!proof.items.some(x=>x.id===i.id)) || [];
  return <section className="space-y-2 text-sm">
    <strong>Bản {proof.edition} · {proof.items.length} ảnh · {proof.batch?.slice(0,8)}</strong>
    {removed.length>0 && <p>Đã bỏ · {removed.map(i=>i.name).join(", ")}</p>}
    {proof.items.map(item=>{
      const prior=previous?.items.find(i=>i.id===item.id);
      return <div className="border-b border-current/10 py-2 break-words" key={item.id}>
        <div className="flex min-w-0 items-center gap-2">
          {check && <Input unstyled withBaseStyles={false} aria-label={"Đã khớp "+item.name} type="checkbox" checked={checked?.includes(item.id)} onChange={()=>check(item.id)}/>}
          {item.drive?<a className="min-w-0 underline" href={"https://drive.google.com/open?id="+encodeURIComponent(item.drive)} target="_blank" rel="noreferrer">{item.name}</a>:item.name}
          {previous && (!prior?" · Mới":JSON.stringify(prior.notes)!==JSON.stringify(item.notes)?" · Đổi lời dặn":"")}
        </div>
        {item.notes.map((note,index)=><p className="whitespace-pre-line" key={index}>{note}</p>)}
      </div>;
    })}
  </section>;
}

export default function ProofPanel({gallery,task}:{gallery?:string;task?:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [staff,setStaff]=useState<Extract<Awaited<ReturnType<typeof manageProof>>,{success:true}>["data"]>();
  const [jobs,setJobs]=useState<Extract<Awaited<ReturnType<typeof editorProof>>,{success:true}>["data"]>();
  const [checked,setChecked]=useState<string[]>([]);
  const [blocked,setBlocked]=useState(false);
  const [folder,setFolder]=useState("");
  const [matches,setMatches]=useState<string[]>([]);
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function load(command?:Parameters<typeof manageProof>[1],ack?:string){
    setBusy(true);setError("");
    try{
      if(gallery){
        if(command){
          const write=await manageProof(gallery,command);
          if(!write.success) throw new Error(write.error);
        }
        const result=await manageProof(gallery,{action:"read"});
        if(!result.success) throw new Error(result.error);
        setStaff(result.data);setBlocked(false);setChecked([]);setReason("");
      } else if(task){
        const result=await editorProof(task,ack);
        if(!result.success) throw new Error(result.error);
        setJobs(result.data);
      }
    }catch(e){setError(e instanceof Error?e.message:"Chưa tải được phiếu");}
    finally{setBusy(false);}
  }
  const proof=staff?.receipt;
  async function checkSources(mode:"raw"|"local"|"drive"){
    if(!proof?.batch)return;
    setBusy(true);setError("");setFolder("");setMatches([]);setChecked([]);setBlocked(true);
    try{
      if(mode==="drive"){
        const result=await prepareProofDrive(proof.batch);
        if(!result.success)throw new Error(result.error);
        setFolder(result.data.url); setBlocked(false);
      }else{
        const directory=await window.showDirectoryPicker({mode:"read"});
        const rows=reconcileProof(proof.items,await scanDirectoryForFiles(directory,null),mode);
        setBlocked(rows.some(row=>!!row.issue));
        setMatches(rows.map(x=>x.item.name+" · "+(x.issue||x.source?.name)));
      }
    }catch(e){setError(e instanceof Error?e.message:"Không đọc được thư mục");}
    finally{setBusy(false);}
  }
  const compact=!!gallery && (!staff?.enabled || !proof || !staff.locked);
  return <>
    <Button unstyled aria-label="Phiếu hậu kỳ" title="Phiếu hậu kỳ" className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary/10" onClick={()=>{setStaff(null);setJobs(undefined);setFolder("");setMatches([]);dialog.current?.showModal();void load();}}>
      <ClipboardCheck size={18} strokeWidth={1.75}/><span className="hidden sm:inline">Phiếu hậu kỳ</span>
    </Button>
    <SheetDialog ref={dialog} aria-label="Phiếu hậu kỳ" className="proof-sheet" data-compact={compact}>
      <header className="flex shrink-0 items-center justify-between gap-2 px-5 pt-3 pb-1">
        <h2 className="text-base font-medium">Phiếu hậu kỳ</h2>
        <Button unstyled aria-label="Đóng" className="-mr-3 inline-flex size-11 items-center justify-center rounded-full text-text-secondary hover:bg-bg-hover" onClick={()=>dialog.current?.close()}>
          <X size={18} strokeWidth={1.7}/>
        </Button>
      </header>
      <div className="proof-content">
      {error && <p role="alert">{error}</p>}
      {busy && <p>Đang xử lý…</p>}
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        {staff && (!staff.enabled ? <>
          <p className="text-text-secondary">Khách có mật khẩu có thể chốt ảnh theo hạn mức của album. Các ảnh đã chọn vẫn được giữ trong bản nháp.</p>
          <Button variant="primary" className="mt-1 w-full" onClick={()=>load({action:"enable"})}>Bật chốt ảnh</Button>
        </> : !proof || !staff.locked ? <p>Đang chờ khách chốt{proof?" lại sau bản "+proof.edition:""}.</p> : <>
          <p>{staff.requested?"Khách yêu cầu đổi ảnh":staff.acknowledged?"Editor đã nhận":staff.task?"Đã giao việc":"Đánh dấu từng tệp sau khi kiểm tra đúng nguồn."}</p>
          {!staff.task&&!staff.requested&&<div className="space-y-2">
            <Button variant="secondary"  onClick={()=>{if(window.confirm("Tạo thư mục và lối tắt trong Drive cho bản chốt này?")) void checkSources("drive");}}>Tạo lối tắt Drive theo bản chốt</Button>
            {isFileSystemAccessSupported()&&<>
              <Button variant="secondary"  onClick={()=>checkSources("local")}>Đối chiếu tên tệp</Button>
              <Button variant="secondary"  onClick={()=>checkSources("raw")}>Đối chiếu RAW</Button>
            </>}
            {folder&&<a className="block underline" href={folder} target="_blank" rel="noreferrer">Xem thư mục Drive đã đối chiếu</a>}
            {matches.map((line,i)=><p key={i} className="text-sm">{line}</p>)}
          </div>}
          {proof.batch&&<ReviewRound key={proof.batch} proof={proof} archive={staff.requested}/>}
          {staff.previous?.batch&&<details><summary>Lịch sử bản trước</summary><ReviewRound proof={staff.previous} archive/></details>}
          <Files proof={proof} previous={staff.previous} checked={checked} check={staff.task?undefined:id=>setChecked(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])}/>
          {!staff.task&&!staff.requested && <>
            {blocked && <p role="alert">Cần kiểm tra lại nguồn trước khi giao việc.</p>}
            <p>Đã đối chiếu {checked.length}/{proof.items.length} · Chọn công việc để giao</p>
            {!staff.tasks.length && <p>Chưa có việc hậu kỳ được phân công trong hợp đồng.</p>}
            {staff.tasks.map(t=><Button variant="secondary" key={t.id}  disabled={blocked || checked.length!==proof.items.length}
              onClick={()=>load({action:"publish",task:t.id,batch:proof.batch!,checked})}>Giao · {t.label}</Button>)}
          </>}
          <Input unstyled className="w-full rounded-lg border p-2" placeholder="Lý do mở lại" value={reason} onChange={e=>setReason(e.target.value)}/>
          <Button variant="secondary"  disabled={!reason.trim()} onClick={()=>load({action:"reopen",batch:proof.batch!,reason})}>Mở lại để khách chọn</Button>
        </>)}
        {jobs?.length===0 && <p>Chưa có bản chốt đang giao cho việc này.</p>}
        {jobs?.map(j=><div className="space-y-3" key={j.proof.batch}><Files proof={j.proof}/>{j.received&&!j.paused&&<ReviewRound proof={j.proof} editor/>}
          {j.paused?"Tạm dừng để rà yêu cầu đổi ảnh":j.received?"Đã nhận phiếu":<Button variant="secondary"  onClick={()=>load(undefined,j.proof.batch)}>Xác nhận nhận việc</Button>}
        </div>)}
      </fieldset>
      </div>
    </SheetDialog>
  </>;
}
