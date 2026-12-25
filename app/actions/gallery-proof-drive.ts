"use server";

import { requireContractWriteAccess,withAuth } from "@/lib/auth_utils";
import { getValidGoogleToken,hasGoogleScope } from "@/lib/google-auth";
import { findOrCreateDriveFolder,createDriveShortcut } from "@/lib/google-drive-oauth";
import { missingShortcuts,reconcileProof,type ProofSource } from "@/lib/gallery/proof-sources";
import type { GalleryProof } from "@/types/gallery-proof";
import type { SupabaseClient } from "@supabase/supabase-js";

async function listFiles(folder:string,token:string) {
  if(!/^[\w-]+$/.test(folder))throw new Error("Mã thư mục không hợp lệ");
  const files:ProofSource[]=[];
  let page="";
  do {
    const params=new URLSearchParams({q:"'"+folder+"' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'",
      fields:"nextPageToken,files(id,name,shortcutDetails(targetId))",pageSize:"1000",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
    if(page)params.set("pageToken",page);
    const response=await fetch("https://www.googleapis.com/drive/v3/files?"+params,{
      headers:{Authorization:"Bearer "+token},cache:"no-store",
    });
    if(!response.ok)throw new Error("Chưa đọc được thư mục Drive. Kiểm tra quyền truy cập.");
    const result=await response.json();
    for(const f of result.files)files.push({name:f.name,target:f.shortcutDetails?.targetId||f.id});
    page=result.nextPageToken;
  }while(page);
  return files;
}

// Both paths validate the same live receipt. Only prepareProofDrive may create shortcuts.
async function verifySource(db:Parameters<typeof requireContractWriteAccess>[0],user:string,batch:string){
    await requireContractWriteAccess(db,user);
    const client:SupabaseClient=db;
    const {data:row}=await client.from("gallery_selection_batches").select("gallery_id,receipt,edition,galleries!inner(drive_folder_id,proof_locked)")
      .eq("id",batch).is("reopened_at",null).is("change_requested_at",null).single();
    const gallery=Array.isArray(row?.galleries)?row.galleries[0]:row?.galleries;
    const folder=gallery?.drive_folder_id;
    const proof=row?.receipt as GalleryProof|undefined;
    if(!folder||!proof||!row||!gallery?.proof_locked)throw new Error("Cần bản chốt đang hiệu lực và thư mục Drive.");
    const {data:studio}=await db.from("studio_info").select("id,google_oauth").limit(1).single();
    if(!studio?.google_oauth)throw new Error("Chưa liên kết Google Drive");
    const auth=await getValidGoogleToken(db,studio);
    if(!hasGoogleScope(auth.granted_scopes,"https://www.googleapis.com/auth/drive"))throw new Error("Thiếu quyền Drive");
    const token=auth.access_token;
    const issues=reconcileProof(proof.items,await listFiles(folder,token),"drive").filter(x=>x.issue);
    return {client,row,folder,proof,token,issues};
}

export async function inspectProofDrive(batch:string){
  return withAuth(async(db,user)=>{
    const {issues}=await verifySource(db,user,batch);
    return issues.map(x=>x.item.name+" · "+x.issue);
  });
}

export async function prepareProofDrive(batch:string) {
  return withAuth(async(db,user)=>{
    const {client,row,folder,proof,token,issues}=await verifySource(db,user,batch);
    if(issues.length)throw new Error(issues.map(x=>x.item.name+" · "+x.issue).join(", "));
    const name="Mood - "+batch;
    const {data:job,error}=await client.from("gallery_filter_jobs").insert({
      gallery_id:row.gallery_id,proof_batch_id:batch,folder_id:folder,folder_name:name,status:"processing",
      total_files:proof.items.length,copied_files:0,
    }).select("id").single();
    if(error||!job)throw new Error("Đang có tác vụ hoặc chưa thể ghi nhật ký Drive.");
    let copied=0;
    try{
      const dest=await findOrCreateDriveFolder(token,name,folder);
      const missing=missingShortcuts(proof.items,await listFiles(dest,token));
      copied=proof.items.length-missing.length;
      for(const item of missing){
        await createDriveShortcut(token,item.drive!,item.name,dest);
        copied++;
      }
      if(missingShortcuts(proof.items,await listFiles(dest,token)).length)throw new Error("Chưa đủ tệp");
      const {data:active}=await client.from("gallery_selection_batches").select("id").eq("id",batch)
        .is("reopened_at",null).is("change_requested_at",null).single();
      if(!active)throw new Error("Phiếu đã thay đổi");
      const done=await client.from("gallery_filter_jobs").update({status:"success",folder_id:dest,copied_files:copied}).eq("id",job.id);
      if(done.error)throw new Error("Không ghi được kết quả");
      return {url:"https://drive.google.com/drive/folders/"+dest,count:copied};
    }catch{
      await client.from("gallery_filter_jobs").update({status:"failed",copied_files:copied}).eq("id",job.id);
      throw new Error("Drive chưa xác nhận đủ tệp. Lần chạy tiếp theo sẽ đối chiếu lại từng lối tắt.");
    }
  });
}
