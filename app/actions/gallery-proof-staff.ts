"use server";

import { requireContractWriteAccess, requireContractAccess, withAuth } from "@/lib/auth_utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryProof } from "@/types/gallery-proof";
import { revalidatePath } from "next/cache";

export async function proofQueue(contractId: string) {
  return withAuth(async (db, user) => {
    await requireContractAccess(db, user);
    const client: SupabaseClient = db;
    const {data:albums,error} = await client.from("galleries")
      .select("id,title,proof_locked,selection_limit,selection_deadline")
      .eq("contract_id",contractId).eq("proofing_enabled",true);
    if(error?.code==="42703") return [];
    if(error) throw new Error("Không tải được trạng thái album");
    if(!albums?.length) return [];
    const {data:pending,error:readError}=await client.from("gallery_selection_batches")
      .select("gallery_id,edition,selected_count,change_requested_at,task_id,acknowledged_at")
      .eq("contract_id",contractId).not("edition","is",null).is("reopened_at",null);
    if(readError) throw new Error("Không tải được trạng thái giao việc");
    return albums.map(g=>{
      const b=pending?.find(x=>x.gallery_id===g.id);
      const status=!g.proof_locked?"Đang chọn":!b?"Cần đối chiếu":b.change_requested_at?"Yêu cầu đổi":
        b.acknowledged_at?"Editor đã nhận":b.task_id?"Chờ editor nhận":"Chờ kiểm tra nguồn";
      return {id:String(g.id),name:String(g.title||"Album"),status,edition:Number(b?.edition||0),
        selected:Number(b?.selected_count||0),limit:Number(g.selection_limit||0)};
    });
  });
}

// Minimal toolbar projection. The full receipt is fetched only on explicit open.
export async function galleryHandoffState(id:string) {
  return withAuth(async (db,userId)=>{
    await requireContractWriteAccess(db,userId);
    const client:SupabaseClient=db;
    const {data:g,error}=await client.from("galleries").select("proofing_enabled,proof_locked").eq("id",id).single();
    if(error||!g)throw new Error("Không tải được trạng thái album");
    if(!g.proofing_enabled)return {label:"Thiết lập chọn ảnh",urgent:false,count:0,setup:true};
    if(!g.proof_locked)return {label:"Theo dõi lựa chọn",urgent:false,count:0,setup:false};
    const {data:b,error:failed}=await client.from("gallery_selection_batches")
      .select("selected_count,task_id,change_requested_at").eq("gallery_id",id)
      .not("edition","is",null).is("reopened_at",null).order("edition",{ascending:false}).limit(1).maybeSingle();
    if(failed)throw new Error("Không tải được bản chốt");
    return {label:!b?"Kiểm tra bản chốt":b.change_requested_at?"Xem yêu cầu":b.task_id?"Xem công việc":"Giao hậu kỳ",
      urgent:!!b&&(!!b.change_requested_at||!b.task_id),count:Number(b?.selected_count||0),setup:false};
  });
}

type Command = {action:"read"|"enable"} | {action:"publish";batch:string;task:string;checked:string[]} |
  {action:"reopen";batch:string;reason:string};

export async function manageProof(id:string, command:Command) {
  return withAuth(async (db,userId)=>{
    await requireContractWriteAccess(db,userId);
    const client:SupabaseClient=db;
    const {data:g,error}=await client.from("galleries").select("contract_id,proofing_enabled,proof_locked").eq("id",id).single();
    if(error || !g) throw new Error("Chưa có cấu hình chốt ảnh cho album.");
    const {data:rows,error:readError}=await client.from("gallery_selection_batches")
      .select("id,receipt,task_id,change_requested_at,acknowledged_at").eq("gallery_id",id)
      .not("edition","is",null).order("edition",{ascending:false}).limit(2);
    if(readError) throw new Error("Không đọc được bản chốt");
    const batch=rows?.[0];
    const receipt=batch?.receipt as GalleryProof|undefined;
    if(command.action==="read"){
      const {data:tasks,error:taskError}=await db.from("work_tasks")
        .select("id,work_type,deadline,employees:assigned_to(full_name),contract_events!inner(event_type,deleted_at)")
        .eq("contract_id",g.contract_id).in("work_type",["retouch","hau_ky_anh"])
        .not("assigned_to","is",null).eq("contract_events.event_type","hau_ky").is("contract_events.deleted_at",null)
        .not("status","in","(da_huy,hoan_thanh)");
      if(taskError) throw new Error("Không đọc được công việc hậu kỳ");
      return {enabled:!!g.proofing_enabled, locked:!!g.proof_locked,receipt,previous:rows?.[1]?.receipt as GalleryProof|undefined,
        requested:!!batch?.change_requested_at, acknowledged:!!batch?.acknowledged_at,task:batch?.task_id as string|undefined,
        tasks:tasks.map(t=>({id:t.id,label:[t.employees?.full_name,t.work_type,t.deadline,t.id.slice(0,6)].filter(Boolean).join(" · ")}))};
    }
    const payload:Record<string,unknown>={actor:userId};
    if(command.action==="publish"){
      if (!receipt || !receipt.items.every(i=>command.checked.includes(i.id))) throw new Error("Chưa kiểm tra đủ ảnh nguồn");
      payload.batch=command.batch;
      payload.task=command.task;
    } else if(command.action==="reopen"){
      payload.batch=command.batch;
      payload.reason=command.reason.trim().slice(0,500);
    } else if(command.action!=="enable") throw new Error("Thao tác không hợp lệ");
    const result=await client.rpc("gallery_proof",{p_gallery:id,p_action:command.action,p_payload:payload});
    if(result.error) throw new Error(result.error.code==="P0001"?result.error.message:"Không thể cập nhật phiếu");
    revalidatePath("/contracts/"+g.contract_id);
    return null;
  });
}

export async function editorProof(task:string,ack?:string) {
  return withAuth(async(db,user)=>{
    const {data:employee}=await db.from("employees").select("id").eq("auth_user_id",user).eq("status","active").is("deleted_at",null).single();
    if(!employee) throw new Error("Cần tài khoản nhân viên đang hoạt động");
    const {data:assignment}=await db.from("work_tasks").select("contract_id").eq("id",task)
      .eq("assigned_to",employee.id).neq("status","da_huy").single();
    if(!assignment) throw new Error("Chỉ người được phân công mới nhận phiếu");
    const client:SupabaseClient=db;
    const query=client.from("gallery_selection_batches");
    if(ack){
      const {error}=await query.update({acknowledged_at:new Date().toISOString()}).eq("id",ack).eq("task_id",task)
        .eq("contract_id",assignment.contract_id).is("reopened_at",null).is("change_requested_at",null).is("acknowledged_at",null)
        .select("id").single();
      if(error) throw new Error("Phiếu đã thay đổi. Cần mở lại.");
    }
    const {data,error}=await client.from("gallery_selection_batches").select("receipt,change_requested_at,acknowledged_at")
      .eq("task_id",task).eq("contract_id",assignment.contract_id).is("reopened_at",null);
    if(error) throw new Error("Không thể đọc phiếu");
    return data.map(row=>({proof:row.receipt as GalleryProof,paused:!!row.change_requested_at,received:!!row.acknowledged_at}));
  });
}
