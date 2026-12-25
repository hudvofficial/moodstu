// Bridges only the disposable postgres fixture to the browser's action stubs.
const {execFileSync}=require("node:child_process");
const {randomUUID}=require("node:crypto");
module.exports=async function bridge(page,container){
  if(!/^mood-proof-[a-f0-9]{32}$/.test(container))throw Error("Unexpected database");
  const sql=statement=>execFileSync("docker",["exec","-i",container,"psql","-Atq","-U","postgres","-v","ON_ERROR_STOP=1"],{input:statement,encoding:"utf8"}).trim();
  const g=randomUUID(), c=randomUUID(),actor=randomUUID(),task=randomUUID(),ev=randomUUID();
  const photos=[1,2,3,4].map(()=>randomUUID());
  const filename=i=>"Family-"+(i+1)+".jpg";
  sql(`insert into contracts(id) values('${c}');
    insert into galleries(id,contract_id,selection_limit,proofing_enabled) values('${g}','${c}',2,true);
    insert into contract_events values('${ev}','${c}',null,'hau_ky');
    insert into work_tasks values('${task}','${ev}','${c}','retouch','${actor}','dang_lam');
    insert into employees(id,auth_user_id,status) values('${actor}','${actor}','active');
    insert into gallery_images(id,gallery_id,file_name,thumbnail_url,sort_order) values
    ${photos.map((id,i)=>"('"+id+"','"+g+"','"+filename(i)+"','/photo.svg',"+i+")").join(",")};`);
  await page.exposeFunction("runReview",({batch,role,cmd})=>{
    if(!/^[a-f0-9-]{36}$/.test(batch)||!["guest","editor","po"].includes(role))throw Error("Invalid review");
    const data=Buffer.from(JSON.stringify({...cmd,gallery:g,access:1})).toString("base64");
    const who=role==="guest"?"null":"'"+actor+"'";
    return JSON.parse(sql("select gallery_review_v5('"+batch+"','"+role+"',"+who+",convert_from(decode('"+data+"','base64'),'UTF8')::jsonb);"));
  });
  await page.exposeFunction("runProof",cmd=>{
    const action=["read","editor"].includes(cmd.action)?"staff":cmd.action;
    if(!["review","select","note","submit","staff","publish","request_change"].includes(action))throw Error("Invalid action");
    const payload={...cmd,access:1,actor,task,client:"test"};
    if(cmd.image)payload.image=photos[Number(cmd.image.slice(1))-1];
    else if(cmd.rawImage)payload.image=cmd.rawImage;
    if(cmd.ack){
      if(!/^[a-f0-9-]{36}$/.test(cmd.ack))throw Error("Bad ID");
      sql(`update gallery_selection_batches set acknowledged_at=now() where id='${cmd.ack}' and task_id='${task}' and gallery_id='${g}';`);
    }
    const data=Buffer.from(JSON.stringify(payload)).toString("base64");
    return JSON.parse(sql(`select gallery_proof('${g}','${action}',convert_from(decode('${data}','base64'),'UTF8')::jsonb);`));
  });
};
