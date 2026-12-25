"use server";

import { withAuth, requireContractWriteAccess } from "@/lib/auth_utils";
import { createAdminClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requirePublicGalleryAccess } from "./gallery-core";

export type ReviewCommand = {
  kind:"read"|"internal"|"technical"|"source"|"start"|"proof"|"release"|"revise"|"approve";
  photo?:string; body?:string; version?:number;
};
export type ReviewState = {
  phase:string; version:number; link:string|null; round:number;
  events:Array<{kind:string; by:string; time:string; photo:string|null; body:string|null; actor:string|null}>;
};
async function run(db:SupabaseClient,batch:string,role:"po"|"editor"|"guest",actor:string|null,cmd:ReviewCommand,access?:Record<string,unknown>){
  const {data,error}=await db.rpc("gallery_review_v5",{
    p_batch:batch,p_role:role,p_actor:actor,
    p_cmd:{kind:cmd.kind,photo:cmd.photo,body:cmd.body,version:cmd.version,...access}
  });
  if(error||!data)throw new Error(error?.code==="P0001"?error.message:"Không tải được vòng duyệt");
  return data as ReviewState;
}

export async function staffReview(batch:string,asEditor:boolean,cmd:ReviewCommand){
  return withAuth(async(db,user)=>{
    if(!asEditor)await requireContractWriteAccess(db,user);
    return run(db,batch,asEditor?"editor":"po",user,cmd);
  });
}

export async function guestReview(batch:string,album:{id:string;url:string;token:string},cmd:ReviewCommand){
  try{
    const db=await createAdminClient();
    const {gallery}=await requirePublicGalleryAccess(db,album.url,album.token,album.id,"select");
    const data=await run(db,batch,"guest",null,cmd,{
      gallery:album.id,access:gallery.access_version,link:gallery.share_link_id,linkVersion:gallery.share_link_access_version
    });
    return {success:true as const,data};
  }catch{
    return {success:false as const,error:"Phiếu hoặc quyền truy cập đã thay đổi. Vui lòng mở lại album."};
  }
}
