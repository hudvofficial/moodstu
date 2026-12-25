import {beforeEach, describe, expect, it, jest} from "@jest/globals";
import {customerProof} from "@/app/actions/gallery-proof-actions";
import {createAdminClient} from "@/lib/supabase/server";
import {requirePublicGalleryAccess} from "@/app/actions/gallery-core";
import type {ProofCommand} from "@/types/gallery-proof";

jest.mock("@/lib/supabase/server",()=>({createAdminClient:jest.fn()}));
jest.mock("@/app/actions/gallery-core",()=>({requirePublicGalleryAccess:jest.fn()}));
const rpc=jest.fn();
const submit=(cmd:ProofCommand)=>customerProof("album","link","token",cmd);
describe("Quyền chốt ảnh",()=>{
  beforeEach(()=>{
    jest.clearAllMocks();
    jest.mocked(createAdminClient).mockResolvedValue({rpc} as never);
    jest.mocked(requirePublicGalleryAccess).mockResolvedValue({gallery:{
      access_version:3,share_link_id:"verified",share_link_access_version:7,
    }} as never);
    rpc.mockReturnValue({data:{items:[]},error:null});
  });
  it("yêu cầu quyền chọn và chỉ dùng mã link do máy chủ cấp",async()=>{
    await submit({action:"review",actor:"forged",access:100,link:"bad"} as ProofCommand);
    expect(requirePublicGalleryAccess).toHaveBeenCalledWith({rpc},"link","token","album","select");
    expect(rpc).toHaveBeenCalledWith("gallery_proof",{p_gallery:"album",p_action:"review",p_payload:{access:3,link:"verified",linkVersion:7}});
  });
  it("quyền xem không đọc được biên nhận",async()=>{
    jest.mocked(requirePublicGalleryAccess).mockRejectedValueOnce(new Error("invalid"));
    expect((await submit({action:"review"})).proof).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each(["enable","publish","staff","reopen"])("khách không gọi được %s", async action=>{
    await submit({action} as ProofCommand);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("chuyển đúng ghi chú và bản nháp",async()=>{
    await submit({action:"note",image:"A",content:"  giữ tóc ",author:" Lan ",client:"device",revision:12});
    expect(rpc).toHaveBeenCalledWith("gallery_proof",expect.objectContaining({
      p_action:"note",p_payload:expect.objectContaining({content:"giữ tóc",author:"Lan",image:"A",revision:12})}));
  });
  it("không hiển thị lỗi nội bộ",async()=>{
    rpc.mockReturnValueOnce({data:null,error:{code:"PGRST",message:"internal data"}});
    const result=await submit({action:"review"});
    expect(result.error).not.toContain("internal data");
    expect(result.proof).toBeUndefined();
  });
});
