// Offline checks for clipped contract menus. Run with Node from the project root.
// Pass --webkit for WebKit or --built for the CSS produced by next build.
require("./contract-offline.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const webpack = require("webpack");
const {chromium, webkit} = require("playwright");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.resolve(root, name), "utf8");
const engine = process.argv.includes("--webkit") ? webkit : chromium;

async function compile(dir) {
  const put = (file, source) => {
    const dest = path.join(dir, file);
    fs.writeFileSync(dest, source, "utf8");
    return dest;
  };
  const loader = put("loader.cjs", `
    const ts = require(${JSON.stringify(require.resolve("typescript"))});
    module.exports = function(source) {
      return ts.transpileModule(source, {fileName:this.resourcePath,compilerOptions:{
        jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext
      }}).outputText;
    };
  `);
  const mock = put("mock.ts", `
    export const galleryHandoffState = async () => ({
      success:true, data:{label:"Thiết lập chọn ảnh",setup:true,count:0,urgent:false}
    });
    export const fetchInventoryContractOptions = async () => Array.from({length:12},(_,i)=>({
      id:String(i), contract_code:"HD-"+i,customer_name:"Khách số "+i,customer_phone:"000"
    }));
    export const fetchInventoryPickerItems = async () => ({items:Array.from({length:10},(_,i)=>({
      id:String(i),item_code:"VT-"+i,name:"Khung ảnh "+i,unit:"cái",current_stock:2,status:"active"
    }))});
    export const manageProof = async () => ({success:true,data:{enabled:false}});
  `);
  const entry = put("demo.tsx", `
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {ContractsTable} from "@/components/contracts/contracts-table";
    import {ContractsDropdownFilters} from "@/components/contracts/contracts-dropdown-filters";
    import {ContractCustomerSection} from "@/components/contracts/form/ContractCustomerSection";
    import {FormActions} from "@/components/contracts/form/FormActions";
    import {FullpageFormShell} from "@/components/layout/fullpage-form-shell";
    import {StockOutModal} from "@/components/inventory/stock-out-modal";
    import {UnifiedModal} from "@/components/ui/unified-modal";
    import {SimpleSelect} from "@/components/ui/simple-select";
    import {GroupedSelect} from "@/components/ui/grouped-select";
    import {SelectStatus} from "@/components/ui/select/SelectStatus";
    import DatePicker from "@/components/ui/date-picker";
    import {AdminWorkspace} from "@/components/contracts/gallery/admin-workspace";
    import GalleryToolbar from "@/components/contracts/gallery/gallery-toolbar";
    import Lightbox from "@/components/contracts/gallery/gallery-lightbox";

    const noop = () => {};
    const options = Array.from({length:14}, (_,i)=>({value:"v"+i,label:"Dịch vụ "+i,color:"#888"}));
    const choose = value => { window.chosen = value; };
    const services = [...options, {value:"long",label:"Trọn gói chụp ảnh và quay phim phóng sự cưới hai ngày tại nhà cô dâu và chú rể",color:"#999"}];
    const record = {
      id:"demo",contract_code:"HD-0001",customers:{full_name:"Khách mẫu"},status:"dang_thuc_hien",
      service_type:"studio",work_date:"2027-02-18",total_amount:500000,remaining_amount:300000,
      work_tasks:options.slice(0,window.longList?14:5).map(({value})=>({id:value, work_type:"chup_anh",status:"chua_lam"})),
      contract_checklists:options.slice(0,window.longList?14:4).map(({value})=>({id:value,category:"Ảnh",event_stage:"Chụp",item_name:"Mục "+value,is_completed:false})),
      checklist_summary:{total:4,done:0,missing:4}
    };
    const photo = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#4e5352"/></svg>');
    const photos = [1,2].map(id=>({id:String(id),file_name:"Test.jpg",file_group:String(id),thumbnail_url:photo,image_url:photo,is_starred:true,is_selected:true,width:400,height:600}));
    function Toolbar() {
      const [desktop,bindDesktop] = useState(null);
      const [mobile,bindMobile] = useState(null);
      return <><GalleryToolbar galleryTitle="Album mẫu" contractId="demo" breadcrumbItems={[]}
        desktopTools={bindDesktop} mobileTools={bindMobile} activeGalleryId="gallery"
        galleries={[{id:"gallery",title:"Album mẫu",imageCount:2}]} galleryStatus="draft" images={photos}
        groupedImages={[]} totalImageCount={2} albums={[]} selectedCount={0} starredCount={1} totalHearts={1}
        commentCount={0} viewMode="grid" activeFilter="all" fileFilter="all" sortBy="manual"
        onSort={noop} onOpenFilterModal={noop} rawCount={0} jpgCount={2}
        selectedDownloadFiles={[]} allDownloadFiles={[]} fetchAllDownloadFiles={async()=>[]}/>
        <AdminWorkspace desktopTools={desktop} mobileTools={mobile} groups={[]} onImageClick={noop}/></>;
    }
    function Search() {
      const [open,show] = useState(false);
      const [query,search]=useState("An");
      const customer = {searchQuery:query,setSearchQuery:search,showDropdown:open,setShowDropdown:show,
        reopenSearchDropdown:()=>show(true), searchResults:query==="An"?options.map(({value})=>({id:value,full_name:"Khách "+value,phone:"000"})):[],
        selectCustomer:item=>{choose(item.id);show(false)}, openCreateCustomer:()=>{choose("new");show(false)}};
      return <><FullpageFormShell rightPanel={<div/>}>
        <div data-space/><ContractCustomerSection customer={customer}/><div style={{height:800}}/>
      </FullpageFormShell><FormActions onSubmit={noop} onCancel={noop} onSaveDraft={noop}/></>;
    }
    function Demo() {
      switch(window.scene) {
        case "table": return <div className="main-container gap-3 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
          <ContractsTable contracts={[record]} onView={()=>window.chosen="row"}/></div>;
        case "gallery": return <Toolbar/>;
        case "zoom": return <Lightbox images={photos} galleryId="gallery" initialIdx={0} onClose={noop}/>;
        case "customer": return <Search/>;
        case "stock": return <StockOutModal isOpen onClose={noop} initialMode="contract_addon_sale"
          initialContract={{id:"demo",contract_code:"HD-0001",customer_name:"Khách mẫu"}}/>;
        case "dialog": return <UnifiedModal isOpen onClose={noop} title="Thêm sự kiện" footer={<button>Lưu</button>}>
          <SimpleSelect value="v0" onChange={choose} options={services}/>
          <DatePicker testId="event" value="2026-08-10" onChange={choose}/>
        </UnifiedModal>;
        case "filters": return <div className="overflow-x-auto"><ContractsDropdownFilters time="all" service="all" sort="newest" onTimeChange={choose} onServiceChange={choose} onSortChange={choose}/></div>;
        case "form": return <section className="card-base p-4">
          <DatePicker testId="date" value="2026-08-10" onChange={choose}/>
          <SimpleSelect value="v0" onChange={choose} options={services}/>
          <GroupedSelect value="v0" onChange={choose} groups={[{groupName:"Studio",color:"gold",options:services}]}/>
          <SelectStatus current="v0" onUpdate={choose} options={options}/>
          <DatePicker testId="compact" compact value="2026-08-10" onChange={choose}/>
        </section>;
      }
    }
    const table = window.scene === "table";
    const form = window.scene === "customer";
    const inset = table ? "px-2 md:px-6" : form ? "px-2 lg:px-6" : "";
    createRoot(document.getElementById("root")).render(<div className="app-shell-viewport flex">
      {(table||form) && <aside className="hidden w-20 shrink-0 lg:block xl:w-64"/>}
      <main id="main-scroll" className={"relative flex h-screen min-w-0 flex-1 flex-col overflow-y-auto bg-bg-base "+inset}>
        <Demo/>
      </main>
      {table && <nav className="fixed inset-x-0 bottom-0 z-50 h-16 bg-bg-card lg:hidden"/>}
    </div>);
  `);
  await new Promise((ok, fail)=>webpack({
    mode:"production", devtool:false, optimization:{minimize:false}, entry,
    output:{path:dir,filename:"app.js",publicPath:"/"},
    resolve:{alias:{"@":root},extensions:[".tsx",".ts",".js",".mjs"],modules:[path.join(root,"node_modules"),"node_modules"]},
    module:{rules:[{test:/\.tsx?$/,loader}]},
    plugins:[new webpack.DefinePlugin({"process.env":"{}"}),
      new webpack.NormalModuleReplacementPlugin(/^@\/app\/actions\//,mock)]
  },(err,stats)=>err||stats.hasErrors()?fail(err||Error(stats.toString({all:false,errors:true}))):ok()));
  if (process.argv.includes("--built")) {
    const css = path.join(root,".next/static/css");
    return fs.readdirSync(css).filter(f=>f.endsWith(".css")).map(f=>read(path.join(css,f))).join("\n");
  }
  const result = await require("postcss")([require("@tailwindcss/postcss")()]).process(read("app/globals.css"),{from:path.join(root,"app/globals.css")});
  return result.css;
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mood-menus-"));
  let browser;
  try {
    const css = await compile(dir);
    browser = await engine.launch();
    const page = await browser.newPage({offline:true, hasTouch:true});
    await page.route("**/*",route=>route.abort());
    page.setDefaultTimeout(2400);
    const errors = [];
    page.on("pageerror",error=>{errors.push(error.message); console.error(error.message)});
    async function mount(scene, width, height, longList=false) {
      await page.setViewportSize({width,height});
      await page.goto("about:blank");
      await page.setContent('<!doctype html><meta charset="utf-8"><style>'+css+'</style><div id="root"></div>');
      await page.evaluate(args=>Object.assign(window,args),{scene,longList});
      await page.addScriptTag({path:path.join(dir,"app.js")});
      await page.locator("main").waitFor();
    }
    await checkMenus(page, mount);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});

async function checkMenus(page,mount) {
  const failures = [];
  const chosen = () => page.evaluate(()=>window.chosen);
  const hint = page.locator("[role=tooltip]:visible");
  const calendar = page.locator("#datepicker-portal, .animate-slide-up > div:has([data-testid$='-today'])");
  const shots = process.env.MENU_SHOTS;
  let checks = 0;
  async function check(name, target) {
    const id = name + "-" + Object.values(page.viewportSize()).join("x");
    await target.waitFor({state:"visible"});
    await target.evaluate(el=>Promise.allSettled([el,el.parentElement].flatMap(node=>node.getAnimations().map(a=>a.finished))).then(()=>true));
    const r = await target.evaluate(el=>{
      const b = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const hit = [b.left+8,b.left+b.width/2,b.right-8].every(x=>
        [b.top+8,b.top+b.height/2,b.bottom-8].every(y=>el.contains(document.elementFromPoint(x,y))));
      return {hit,box:[b.left,b.top,b.right,b.bottom].map(Math.round),
        fits:b.left>=-1 && b.top>=-1 && b.bottom<=innerHeight+1 && b.right<=innerWidth+1,
        clipped:(el.scrollHeight > el.clientHeight+1 && style.overflowY==="hidden") || el.scrollWidth > el.clientWidth+1,
        overflow:style.overflowY, extra:el.scrollHeight-el.clientHeight};
    });
    checks++;
    if (!r.hit || !r.fits || r.clipped) {
      failures.push(id);
      console.log("FAIL",id,JSON.stringify(r));
    }
    if(shots) await page.screenshot({path:path.join(shots,id+".png")});
  }
  async function endOfMenu(menu,last) {
    // Playwright can scroll even overflow:hidden. Verify a user can get there first.
    await menu.evaluate(el=>{
      if (el.scrollHeight > el.clientHeight + 1) {
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) throw Error("Menu cannot scroll");
        el.scrollTop = el.scrollHeight;
      }
    });
    await last.click({trial:true});
  }
  const only = process.env.CHECK_SCENE;
  const sizes = [[320,568],[390,844],[420,750],[430,800],[640,360],[768,800],[844,320],[844,280],[1023,768],[1024,768],[1280,600],[1280,320],[1440,900],[1920,960]];
  for (const [w,h] of [[568,240],[1024,256],...sizes]) {
    if (!only || only==="gallery") {
      await mount("gallery",w,h);
      for (const [name,selector] of [["display","[title='Hiển thị']"],["sort","[title^='Sắp xếp ·']"],["actions","[aria-label='Tác vụ']"]]) {
        const trigger=page.locator(selector+":visible");
        await trigger.click();
        const menu=trigger.locator("..").locator(":scope > div").last();
        await check(name,menu);
        const last=name==="display" && w>=1024 ? menu.getByRole("slider") : menu.getByRole("button").last();
        if (name==="actions") {
          assert.match(await last.textContent(),/Tải tất cả/);
          if (h>=568) assert(await menu.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
        }
        await endOfMenu(menu,last);
        if (name==="actions" && shots) await page.screenshot({path:path.join(shots,"actions-end-"+w+"x"+h+".png")});
        await trigger.click();
      }
      await mount("zoom",w,h);
      await page.locator("summary").click();
      const zoom=page.locator("details[open] > div");
      await check("zoom",zoom);
      await endOfMenu(zoom,zoom.getByRole("button").last());
    }
    if(h<280) continue;
    if (!only || only==="table") {
      await mount("table",w,h);
      for(const [name,selector,title] of [
        ["progress","[aria-label='Tiến độ công việc']","Sản xuất"],
        ["missing","[aria-label^='Thiếu ']","Mục v0"],
        ["events","[aria-label*='mốc sự kiện']","Mốc sự kiện"]]) {
        if(w<768 && name!=="progress")continue;
        const badge=page.locator(selector).first();
        await badge.waitFor();
        await badge.hover();
        await check(name,hint);
        assert((await hint.textContent()).includes(title));
        await page.mouse.move(1,1);
        await hint.waitFor({state:"hidden"});
        if (name==="progress") {
          const count = badge.getByText("0/5",{exact:true});
          assert(await count.evaluate(el=>{
            const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.right-2, r.top+r.height/2));
          }), "progress hidden by fixed column at "+w);
        }
      }
      if (w < 1024) {
        await page.locator("[aria-label='Tiến độ công việc']").tap();
        assert.equal(await chosen(),"row");
        await hint.waitFor({state:"hidden"});
      }
    }
    if (!only || only==="customer") {
      await mount("customer",w,h);
      await page.locator("[data-space]").evaluate(el=>{
        const field = document.querySelector("input");
        const bottom = document.querySelector("footer").getBoundingClientRect().top || innerHeight;
        el.style.height = (bottom - field.getBoundingClientRect().bottom - 30)+"px";
      });
      await page.locator("input").click();
      const create=page.locator(".dropdown-create-action");
      const results=create.locator("..");
      await check("customer",results);
      await results.getByText("Khách v13",{exact:true}).click();
      assert.equal(await chosen(),"v13");
      await page.locator("input").click();
      await page.locator("input").fill("Đôi uyên ương chưa có hồ sơ khách hàng");
      await check("customer-empty",results);
      await create.tap();
      assert.equal(await chosen(),"new");
      await page.locator("input").click();
      await create.waitFor();
      await page.mouse.click(1,1);
      await create.waitFor({state:"hidden"});
    }
    if (!only || only==="form") {
      for (const branch of ["form","filters"]) {
        await mount(branch,w,h);
        for(const index of [0,1,2]) {
          const select=page.getByRole("combobox").nth(index);
          await select.click();
          const panel=page.getByRole("listbox");
          await panel.waitFor();
          await check(branch+index,panel);
          await page.keyboard.press("End");
          const last=panel.getByRole("option").last();
          await last.click({trial:true});
          if(branch==="form" && index!==2) {
            await last.click();
            assert.equal(await chosen(),"long");
          } else await page.keyboard.press("Escape");
          await panel.waitFor({state:"hidden"});
        }
      }
      for(const testId of ["date","compact"]){
        await mount("form",w,h);
        const trigger=page.getByTestId(testId);
        await trigger.evaluate(el=>el.parentElement.parentElement.parentElement.style.marginTop=Math.max(0,innerHeight/2-el.getBoundingClientRect().top-22)+"px");
        await trigger.click();
        await page.getByTestId(testId+"-today").waitFor();
        await check(testId,calendar);
        if (w>=1024 && h>=600) assert(await calendar.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
        const today=page.getByTestId(testId+"-today");
        await endOfMenu(calendar,today);
        await today.click();
        assert.match(await chosen(),/^\d{4}-\d{2}-\d{2}$/);
        await calendar.waitFor({state:"hidden"});
      }
    }
  }
  if (!only || only==="resize") {
    await mount("dialog",1280,800);
    const trigger = page.getByTestId("event");
    await trigger.click();
    for (const [width,height] of [[1280,320],[1023,768],[390,500],[844,320],[1280,820]]) {
      await page.setViewportSize({width,height});
      await page.locator(width<1024 ? ".animate-slide-up [data-testid=event-today]" : "#datepicker-portal").waitFor();
      await check("resize-date",calendar);
    }
    await page.keyboard.press("Escape");
    await calendar.waitFor({state:"hidden"});
    await trigger.click();
    await page.mouse.click(5,5);
    await calendar.waitFor({state:"hidden"});
    await mount("customer",390,844);
    await page.locator("[data-space]").evaluate(el=>el.style.height="120px");
    await page.locator("input").click();
    const results = page.locator(".dropdown-create-action").locator("..");
    for (const height of [844,380,720]) {
      await page.setViewportSize({width:390,height});
      await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
      await check("resize-customer",results);
    }
    await page.locator("#main-scroll").evaluate(el=>el.scrollTop=80);
    await page.waitForFunction(()=>{
      const input=document.querySelector("input").getBoundingClientRect();
      const list=document.querySelector(".dropdown-create-action").parentElement.getBoundingClientRect();
      return Math.abs(list.top-input.bottom-6)<2;
    });
    await page.keyboard.press("Escape");
    await results.waitFor({state:"hidden"});
  }
  if (!only || only==="stock") {
    for (const [w,h] of [[320,568],[390,844],[768,800],[844,320],[1023,768],[1280,600],[1440,900]]) {
      await mount("stock",w,h);
      await page.getByRole("button",{name:"Bỏ chọn hợp đồng"}).click();
      const last = page.getByText("Khách số 11",{exact:true});
      await last.waitFor();
      await check("stock",page.locator(".dropdown-section-label").locator(".."));
      await last.click();
      await page.getByRole("button",{name:"Bỏ chọn hợp đồng"}).waitFor();
      const search = page.getByPlaceholder("Tìm và chọn vật tư...");
      await search.fill("Khung");
      await page.locator(".dropdown-inline").getByRole("button").last().click();
      await page.getByText(/Tồn kho hiện tại/).waitFor();
    }
  }
  if (!only || only==="more") {
    for (const [w,h] of [[320,568],[768,800],[844,320],[1023,768],[1280,600],[1440,900]]) {
      await mount("dialog",w,h);
      await page.getByRole("combobox").click();
      const list = page.getByRole("listbox");
      await check("dialog-select",list);
      await list.getByRole("option").last().click();
      assert.equal(await chosen(),"long");
      await page.getByTestId("event").click();
      await check("dialog-date",calendar);
      await calendar.getByRole("button",{name:/2026/}).click();
      await calendar.getByText("2026",{exact:true}).click();
      await check("dialog-year",calendar);
      await page.locator("#year-2026").click();
      await calendar.getByText("T8",{exact:true}).click();
      await page.getByTestId("event-clear").click();
      assert.equal(await chosen(),"");
      await mount("table",w,h,true);
      for (const selector of ["[aria-label='Tiến độ công việc']","[aria-label^='Thiếu ']"]) {
        if (selector.includes("Thiếu") && w<768) continue;
        const badge=page.locator(selector).first();
        await badge.hover();
        await check(selector.includes("Thiếu")?"long-missing":"long-progress",hint);
        const rect=await hint.boundingBox();
        await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2,{steps:10});
        await endOfMenu(hint,hint.locator("li").last());
        await page.mouse.move(1,1);
        await hint.waitFor({state:"hidden"});
      }
    }
  }
  assert(checks>0,"No matching test scene");
  console.log(engine.name(),checks,"cases",failures.length,"failures");
  assert.deepEqual(failures,[]);
}
