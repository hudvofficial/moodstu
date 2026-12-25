import type { ProofItem } from "@/types/gallery-proof";

export interface ProofSource { name: string; target?: string; path?: string }
export function reconcileProof(items: ProofItem[], files: ProofSource[], mode:"drive"|"local"|"raw") {
  const key=(s:string)=>s.normalize("NFC").toLowerCase();
  const stem=(s:string)=>key(s).replace(/\.[^.]+$/,"");
  const index=new Map<string,ProofSource[]>();
  for(const file of files) {
    if(mode==="raw" && !/\.(arw|cr[23]|nef|raf|dng|rw2|orf|pef)$/i.test(file.name)) continue;
    const k=mode==="raw"?stem(file.name):key(file.name);
    index.set(k,[...index.get(k)||[],file]);
  }
  const keys=items.map(item=>mode==="raw"?stem(item.name):key(item.name));
  return items.map((item,i)=>{
    const matches=index.get(keys[i])||[];
    const conflict=keys.indexOf(keys[i])!==keys.lastIndexOf(keys[i]) || matches.length>1;
    const issue=conflict?"Trùng tên":!matches.length?"Thiếu tệp":mode==="drive"&&(!item.drive||matches[0].target!==item.drive)?"Sai mã nguồn":null;
    return {item,issue,source:issue?null:matches[0]};
  });
}

export function missingShortcuts(items: ProofItem[], destination: ProofSource[]) {
  const rows=reconcileProof(items,destination,"drive");
  if(rows.some(r=>!r.item.drive || (r.issue && r.issue!=="Thiếu tệp")) ||
    destination.some(f=>!items.some(i=>i.drive===f.target && i.name===f.name))) {
    throw new Error("Thư mục có tệp trùng, dư hoặc sai nguồn. Cần kiểm tra trước khi tiếp tục.");
  }
  return rows.filter(r=>r.issue==="Thiếu tệp").map(r=>r.item);
}
