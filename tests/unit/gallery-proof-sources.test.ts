import {reconcileProof,missingShortcuts} from "@/lib/gallery/proof-sources";
import {describe,it,expect} from "@jest/globals";

const items=["A","B"].map(id=>({id,name:id+".jpg",drive:"file-"+id,thumb:null,notes:[]}));
const files=items.map(i=>({name:i.name,target:i.drive}));
describe("Nguồn ảnh theo phiên bản",()=>{
  it("đối chiếu đúng mã Drive",()=>expect(missingShortcuts(items,files)).toEqual([]));
  it("chỉ tạo lại phần thiếu",()=>expect(missingShortcuts(items,files.slice(1))).toEqual([items[0]]));
  it("không lấy tệp cùng tên khác mã",()=>expect(()=>missingShortcuts(items,[{...files[0],target:"wrong"}])).toThrow());
  it("từ chối thư mục dư",()=>expect(()=>missingShortcuts(items,[...files,{name:"C.jpg"}])).toThrow());
  it("từ chối trùng tên khác kiểu chữ",()=>expect(reconcileProof(items,[{name:"A.JPG"},{name:"a.jpg"}],"local")[0].issue).toBe("Trùng tên"));
  it("không đoán giữa hai bản RAW",()=>expect(reconcileProof(items,[{name:"A.ARW"},{name:"A.nef"}],"raw")[0].issue).toBe("Trùng tên"));
  it("khớp RAW cùng tên và bỏ JPEG",()=>expect(reconcileProof(items,[...files,{name:"B.CR3"}],"raw").map(x=>x.source?.name)).toEqual([undefined,"B.CR3"]));
});
