"use client";

import ReviewRound from "@/components/gallery/review-round";
import { ClipboardCheck, X } from "lucide-react";
import { SheetDialog } from "@/components/ui/compact-dialog";
import { useRef,useState } from "react";
import { Radio } from "@/components/ui/radio";
import { inspectProofDrive,prepareProofDrive } from "@/app/actions/gallery-proof-drive";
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

export default function ProofPanel({gallery,task,trigger,label,onChanged}:{gallery?:string;task?:string;trigger?:React.Ref<HTMLButtonElement>;label?:string;onChanged?:()=>void}){
  const [target,setTarget]=useState("");
  const [preview,setPreview]=useState("");
  const [confirm,setConfirm]=useState(false);
  const [source,setSource]=useState("");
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
    if(busy)return;
    setBusy(true);setError("");setSource("");setPreview("");setConfirm(false);
    try{
      if(gallery){
        if(command){
          const write=await manageProof(gallery,command);
          if(!write.success) throw new Error(write.error);
          setStaff(null);onChanged?.();
        }
        const result=await manageProof(gallery,{action:"read"});
        if(!result.success) throw new Error(result.error);
        if(!result.data) throw new Error("Không đọc được trạng thái album");
        setStaff(result.data);setBlocked(false);setChecked([]);setReason("");
        setTarget(result.data.tasks?.length===1?result.data.tasks[0].id:"");
        const current=result.data.receipt;
        if(trigger&&result.data.locked&&!result.data.task&&!result.data.requested&&current?.batch&&current.items.length&&current.items.every(i=>i.drive)){
          setSource("Đang đối chiếu Drive…");
          const scan=await inspectProofDrive(current.batch);
          if(scan.success&&!scan.data.length){setChecked(current.items.map(i=>i.id));setSource("Đã khớp toàn bộ ảnh trên Drive")}
          else if(scan.success){setBlocked(true);setMatches(scan.data);setSource("Cần đối chiếu lại nguồn")}
          else setSource("Chưa truy cập được Drive. Hãy đối chiếu nguồn thủ công.");
        }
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
    setBusy(true);setError("");setFolder("");setMatches([]);setSource("");setChecked([]);setBlocked(true);
    try{
      if(mode==="drive"){
        const result=await prepareProofDrive(proof.batch);
        if(!result.success)throw new Error(result.error);
        setFolder(result.data.url); setBlocked(false);setChecked(proof.items.map(i=>i.id));setSource("Đã xác minh nguồn Drive");
      }else{
        const directory=await window.showDirectoryPicker({mode:"read"});
        const rows=reconcileProof(proof.items,await scanDirectoryForFiles(directory,null),mode);
        setBlocked(rows.some(row=>!!row.issue));
        setChecked(rows.filter(r=>!r.issue).map(r=>r.item.id));
        setMatches(rows.map(x=>x.item.name+" · "+(x.issue||x.source?.name)));
      }
    }catch(e){setError(e instanceof Error?e.message:"Không đọc được thư mục");}
    finally{setBusy(false);}
  }
  const title=gallery?(staff?(!staff.enabled?"Thiết lập chọn ảnh":!staff.locked?"Theo dõi lựa chọn":staff.requested?"Yêu cầu đổi ảnh":staff.task?"Xem công việc":"Giao hậu kỳ"):label||"Chọn ảnh"): "Công việc hậu kỳ";
  const compact=!!gallery && (!staff?.enabled || !proof || !staff.locked);
  return <>
    <Button ref={trigger} unstyled disabled={busy} aria-label={label||"Phiếu hậu kỳ"} title={title} className={trigger?"hidden":"inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary/10"} onClick={()=>{setStaff(null);setJobs(undefined);setFolder("");setMatches([]);dialog.current?.showModal();void load();}}>
      <ClipboardCheck size={18} strokeWidth={1.75}/><span className="hidden sm:inline">{title}</span>
    </Button>
    <SheetDialog ref={dialog} aria-label={title} className="proof-sheet" data-compact={compact}>
      <header className="flex shrink-0 items-center justify-between gap-2 px-5 pt-3 pb-1">
        <h2 className="text-base font-medium">{title}</h2>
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
          <div className="flex items-center gap-2">
            {proof.items.slice(0,4).map(item=>item.thumb&&<Button unstyled key={item.id} className="w-11 shrink-0" onClick={()=>setPreview(preview===item.id?"":item.id)}>
              <img src={item.thumb} alt={item.name} className="h-16 w-11 rounded-md object-cover"/>
            </Button>)}
            <span className="text-text-secondary">{proof.items.length} ảnh · Bản {proof.edition}</span>
          </div>
          {preview&&proof.items.filter(i=>i.id===preview&&i.thumb).map(i=><img key={i.id} src={i.thumb!} alt={i.name} className="mx-auto max-h-52"/>)}
          <p>{staff.requested?"Khách yêu cầu đổi ảnh":staff.acknowledged?"Editor đã nhận":staff.task?"Đã giao việc":source||"Đánh dấu từng tệp sau khi kiểm tra đúng nguồn."}</p>
          {!staff.task&&!staff.requested&&<details open={blocked||!!folder}><summary className="cursor-pointer py-2 text-primary">Công cụ đối chiếu nguồn</summary><div className="space-y-2">
            <Button variant="secondary"  onClick={()=>{if(window.confirm("Tạo thư mục và lối tắt trong Drive cho bản chốt này?")) void checkSources("drive");}}>Tạo lối tắt Drive theo bản chốt</Button>
            {isFileSystemAccessSupported()&&<>
              <Button variant="secondary"  onClick={()=>checkSources("local")}>Đối chiếu tên tệp</Button>
              <Button variant="secondary"  onClick={()=>checkSources("raw")}>Đối chiếu RAW</Button>
            </>}
            {folder&&<a className="block underline" href={folder} target="_blank" rel="noreferrer">Xem thư mục Drive đã đối chiếu</a>}
            {matches.map((line,i)=><p key={i} className="text-sm">{line}</p>)}
          </div></details>}
          {proof.batch&&<ReviewRound key={proof.batch} proof={proof} archive={staff.requested}/>}
          {staff.previous?.batch&&<details><summary>Lịch sử bản trước</summary><ReviewRound proof={staff.previous} archive/></details>}
          <details open={checked.length!==proof.items.length&&!staff.task&&!staff.requested}><summary className="cursor-pointer py-2">Danh sách ảnh và ghi chú · {proof.items.reduce((n,i)=>n+i.notes.length,0)}</summary><Files proof={proof} previous={staff.previous} checked={checked} check={staff.task||staff.requested?undefined:id=>setChecked(ids=>ids.includes(id)?ids.filter(x=>x!==id):[...ids,id])}/></details>
          {!staff.task&&!staff.requested && <>
            {blocked && <p role="alert">Cần kiểm tra lại nguồn trước khi giao việc.</p>}
            <p>Đã đối chiếu {checked.length}/{proof.items.length} · Chọn công việc để giao</p>
            {!staff.tasks.length && <p>Chưa có việc hậu kỳ được phân công trong hợp đồng.</p>}
            {staff.tasks.map(t=><label key={t.id} className="flex min-h-11 cursor-pointer items-center gap-2">
              <Radio name="handoff-task" className="shrink-0" checked={target===t.id} onChange={()=>setTarget(t.id)}/>{t.label}
            </label>)}
            {staff.tasks.length>0&&<Button className="w-full" disabled={!target||!proof.batch||blocked||!proof.items.length||checked.length!==proof.items.length}
              onClick={()=>load({action:"publish",task:target,batch:proof.batch!,checked})}>Giao việc</Button>}
          </>}
          <details open={staff.requested}><summary className="cursor-pointer py-2 text-text-secondary">Mở lại lựa chọn</summary><Input label="Lý do mở lại" value={reason} onChange={e=>{setReason(e.target.value);setConfirm(false)}}/>
          <Button variant="secondary"  disabled={!reason.trim()} onClick={()=>confirm?load({action:"reopen",batch:proof.batch!,reason}):setConfirm(true)}>{confirm?"Xác nhận mở lại":"Mở lại để khách chọn"}</Button>{confirm&&<p>Bản chốt này sẽ ngừng áp dụng.</p>}</details>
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
