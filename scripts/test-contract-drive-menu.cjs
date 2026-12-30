// node scripts/test-contract-drive-menu.cjs [--baseline[=REV]] [--built] [--webkit]
// Mount the real contract card and controls offline. No Next server or Drive requests.
require("./contract-offline.cjs");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const webpack = require("webpack");
const { chromium, webkit } = require("playwright");

const root = path.resolve(__dirname, "..");
const source = "components/contracts/detail/drive-gallery-block.tsx";
const read = file => fs.readFileSync(path.resolve(root, file), "utf8");
const engine = process.argv.includes("--webkit") ? webkit : chromium;

async function bundle(dir) {
  function put(file, text) {
    const dest = path.join(dir, file);
    fs.writeFileSync(dest, text, "utf8");
    return dest;
  }
  const baseline = process.argv.find(arg => /^--baseline(=[\w./~^-]+)?$/.test(arg));
  const component = baseline
    ? execFileSync("git", ["show", "--end-of-options", (baseline.split("=")[1] || "HEAD") + ":" + source], { cwd: root, encoding: "utf8" })
    : read(source);
  put("card.tsx", component);
  const mocks = put("mocks.ts", `
    export const useRouter = () => ({ push: url => window.calls.push(url) });
    export const useModal = () => ({ openModal: name => window.calls.push(name) });
    export const useQueryClient = () => ({});
    export const galleryKeys = {}, toast = () => {};
    export const useGalleriesQuery = (_, data) => ({data});
    export const useDeliveryDateQuery = () => ({data:"2027-01-22"});
    export const useRetouchProgressQuery = () => ({});
    export const useSyncGalleryMutation = () => ({mutate:id => window.calls.push("sync:" + id)});
    export const useDeleteGalleryMutation = () => ({mutate:() => window.calls.push("delete")});
    export const useUpdateDriveFolderUrlMutation = () => ({});
  `);
  const entry = put("entry.tsx", `
    import { createRoot } from "react-dom/client";
    import { TwoColumnGrid } from "@/components/layout/fullpage-form-shell";
    import { LazyLoad } from "@/components/ui/lazy-load";
    import DriveGalleryBlock from "./card";
    const folder = {id:"a", title:"Album mẫu", imageCount:33, selectedCount:0};
    const linked = {...folder, id:"b", title:"Album có link", drive_folder_url:"https://drive.invalid/b"};
    function Panel() {
      return <div className="flex flex-col gap-6">
        <div data-spacer />
        <LazyLoad><DriveGalleryBlock contractId="demo" initialGalleries={window.multiple ? [folder, linked] : [folder]} /></LazyLoad>
        <section className="card-base p-5 h-96">Phiếu thu</section>
      </div>;
    }
    window.calls = [];
    createRoot(document.getElementById("root")).render(
      <main id="main-scroll" className="h-screen overflow-y-auto bg-bg-base px-2 lg:px-6">
        <div className="detail-shell-page">
          <div className="hidden lg:block"><TwoColumnGrid rightPanel={<Panel />}><div style={{height:1500}} /></TwoColumnGrid></div>
          <div className="lg:hidden"><Panel /></div>
        </div>
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-bg-card h-16 pb-2 border-t border-border box-content">Menu</nav>
      </main>
    );
  `);
  const loader = put("loader.cjs", `
    const ts = require(${JSON.stringify(require.resolve("typescript"))});
    module.exports = function(text) {
      return ts.transpileModule(text, {fileName: this.resourcePath, compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext
      }}).outputText;
    };
  `);
  await new Promise((resolve, reject) => webpack({
    mode: "production", devtool: false, optimization: { minimize: false }, entry,
    output: { path: dir, filename: "app.js" },
    resolve: { alias: { "@": root }, extensions: [".tsx", ".ts", ".js", ".mjs"], modules: [path.join(root, "node_modules"), "node_modules"] },
    module: { rules: [{test: /\.tsx?$/, loader}] },
    plugins: [new webpack.NormalModuleReplacementPlugin(
      /^(next\/navigation|@tanstack\/react-query|@\/lib\/(context\/modal-context|toast-utils)|@\/hooks\/use-gallery-queries)$/, mocks
    )],
  }, (err, stats) => err || stats.hasErrors() ? reject(err || Error(stats.toString({all:false, errors:true}))) : resolve()));
  if (process.argv.includes("--built")) {
    const css = path.join(root, ".next/static/css");
    return fs.readdirSync(css).filter(f => f.endsWith(".css")).map(f => read(path.join(css, f))).join("\n");
  }
  const compiler = await require("@tailwindcss/node").compile(read("app/globals.css"), {
    base: path.join(root, "app"), onDependency() {},
  });
  return compiler.build([component, read(entry), read("components/layout/fullpage-form-shell.tsx"),
    read("components/ui/button.tsx"), read("components/ui/unified-modal.tsx")].join(" ").split(/[\s"'`]+/));
}

async function run() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "drive-menu-"));
  let browser;
  try {
    const css = await bundle(temp);
    browser = await engine.launch();
    const page = await browser.newPage({hasTouch:true, offline:true});
    await page.route("**/*", route => route.abort());
    page.setDefaultTimeout(3000);
    page.on("pageerror", error => console.error(error.message));
    const failures = [];
    for (const width of [320, 390, 639, 640, 768, 1023, 1024, 1280, 1440, 1680]) {
      const height = 720;
      await page.setViewportSize({width, height});
      for (const multiple of [false, true]) {
        await page.goto("about:blank");
        await page.setContent('<!doctype html><meta charset="utf-8"><style>' + css + '</style><div id="root"></div>');
        await page.evaluate(value => { window.multiple = value; }, multiple);
        await page.addScriptTag({path:path.join(temp,"app.js")});
        const trigger = page.getByRole("button", {name:"Thao tác khác",exact:true}).last();
        await trigger.waitFor();
        if (multiple) {
          await trigger.evaluate(button => {
            const panel = button.closest("section").parentElement.parentElement;
            const spacer = panel.querySelector("[data-spacer]");
            const bottom = document.querySelector("nav").getBoundingClientRect().top || innerHeight;
            spacer.style.height = (bottom - button.getBoundingClientRect().bottom - 12) + "px";
          });
        }
        const press = locator => width < 1024 ? locator.tap() : locator.click();
        await press(trigger);
        const menu = page.getByRole("menu");
        await menu.waitFor();
        const items = page.getByRole("menuitem");
        const expected = multiple && width < 640 ? 4 : 3;
        assert.equal(await items.count(), expected);
        const blocked = await items.evaluateAll(nodes => nodes.filter(node => {
          const r = node.getBoundingClientRect();
          return [r.top + 2, r.top + r.height / 2, r.bottom - 2].some(y =>
            !node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        }).map(node => node.textContent));
        const label = width + (multiple ? "-bottom" : "-single");
        if (process.env.DRIVE_MENU_SHOTS) {
          await page.screenshot({path:path.join(process.env.DRIVE_MENU_SHOTS, label + ".png")});
        }
        if (blocked.length) {
          failures.push(label + " blocked: " + blocked.join(", "));
          continue;
        }
        assert(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth), label);
        if (width === 1440 && !multiple) {
          const checkDirection = async above => {
            const button = await trigger.boundingBox();
            const box = await menu.boundingBox();
            return above ? box.y >= 0 && box.y + box.height <= button.y : box.y >= button.y + button.height;
          };
          assert(await checkDirection(false));
          await page.setViewportSize({width, height:310});
          await page.waitForFunction(() => document.querySelector('[role="menu"]').getBoundingClientRect().bottom <= innerHeight);
          assert(await checkDirection(true));
          await page.setViewportSize({width, height});
          await page.waitForFunction(() => document.querySelector('[role="menu"]').getBoundingClientRect().top >
            document.querySelector('[aria-expanded="true"]').getBoundingClientRect().bottom);
          assert(await checkDirection(false));
        }
        await page.keyboard.press("Escape");
        await menu.waitFor({state:"hidden"});
        await press(trigger);
        await press(page.getByRole("heading", {name:"File ảnh & Drive"}));
        await menu.waitFor({state:"hidden"});
        await press(trigger);
        await press(page.getByRole("menuitem", {name:"Đồng bộ lại"}));
        await menu.waitFor({state:"hidden"});
        assert.deepEqual(await page.evaluate(() => window.calls), [multiple ? "sync:b" : "sync:a"]);
        await press(trigger);
        await press(page.getByRole("menuitem", {name:"Sửa link Drive"}));
        await page.getByRole("button", {name:"Hủy sửa"}).click();
        await press(trigger);
        await press(page.getByRole("menuitem", {name:"Xóa thư mục"}));
        await page.getByText("Xóa thư mục ảnh", {exact:true}).waitFor();
        assert.deepEqual(await page.evaluate(() => window.calls), [multiple ? "sync:b" : "sync:a"]);
        console.log(label, expected + "/" + expected);
      }
    }
    assert.equal(failures.length, 0, failures.join("\n"));
  } finally {
    await browser?.close();
    fs.rmSync(temp, {recursive:true, force:true});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
