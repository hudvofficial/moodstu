# Giảm đỉnh RAM build Vercel — phương án đã duyệt

## Phạm vi

Chỉ tối ưu build Next.js. Giữ TypeScript, Webpack, PWA, Sentry và quy trình GitHub → Vercel. Không đổi nghiệp vụ, dependency, dữ liệu hay cờ công nợ. PO duyệt phương án; chưa push/deploy.

## Đối chứng

Vercel 2 CPU/8 GB: `6572e011` (2.0.11) READY; `c3e6c971` (2.0.12) biên dịch xong, bị container kill ở bước `Running TypeScript`, exit 137. Cả hai có restore cache, nguồn cache khác nhau.

Local: `git archive` từng SHA, Linux Docker Node 24.11.0, pnpm 10.28.0 frozen lockfile, cùng dependency volume, 2 CPU quota, 8 GiB không swap, cold build, env giả, READ=1/ghi=0. Dùng `next build --webpack` và `node scripts/verify-pwa-build-artifact.mjs`; đo `memory.peak` cgroup (gồm page cache), `memory.current` mỗi 3 giây và RSS từng tiến trình. Đo TypeScript riêng với `next typegen` rồi `tsc --noEmit --incremental false --extendedDiagnostics`.

| Bản | Heap Node tối đa | Đỉnh container | Kết quả |
|---|---:|---:|---|
| 2.0.11 nguyên trạng | 6 GiB | 8,00 GiB | Build và PWA đạt; chạm trần |
| 2.0.12 nguyên trạng | 6 GiB | 8,00 GiB | Build và PWA đạt; chạm trần |
| 2.0.12 + `webpackBuildWorker` | 6 GiB | 6,66 GiB | Build và PWA đạt |
| 2.0.12 + worker + `webpackMemoryOptimizations` | 6 GiB | 6,46 GiB | Build và PWA đạt |
| 2.0.12 + hai cờ | Mặc định Docker | 3,15 GiB | V8 hết heap lúc compile, không phải container OOM |
| 2.0.12 + hai cờ | 5 GiB | 6,60 GiB | Build và PWA đạt; không chạm trần |

TypeScript chạy riêng đạt cả hai: 2,11 GiB (3.629 file) vs 1,80 GiB (3.635 file), không thấy tăng trong phép đo này. Cấu hình `webpack` tùy biến làm Next.js không tự bật build worker. Trong ca 2.0.12 nguyên trạng, tiến trình build còn giữ ~3,2 GiB RSS khi TypeScript đã chạy. Bật worker: tiến trình chính còn ~0,23 GiB RSS ở cùng bước. Đỉnh mẫu tại bước TypeScript giảm 7,98 → 4,73 GiB ở phương án heap 5 GiB. Cả 94 dòng route đầu ra giống bản không đổi. Không tái hiện được container kill của Vercel trong ca đối chứng heap 6 GiB; chạm trần là có thật, chưa đo phần chênh từ môi trường Vercel/cache/Sentry upload.

## Phương án đã duyệt

1. `next.config.ts`: bật `experimental.webpackBuildWorker` và `experimental.webpackMemoryOptimizations`. `package.json`: gọi Next bằng `node --max-old-space-size=5120` cho **lệnh build**, chạy được trên Windows/Linux, không thêm dependency hay đổi biến runtime. Không dùng `ignoreBuildErrors`.
2. Xem diff trước push. Xác minh Vercel trên commit tối ưu bằng build không dùng cache cũ: READY, TypeScript/PWA đạt, có hai route công nợ, production trỏ đúng SHA. Giữ `NEXT_PUBLIC_INVENTORY_CREDIT_READ=1` và `NEXT_PUBLIC_INVENTORY_CREDIT=0`.
3. Nếu Vercel vẫn lỗi: xem báo cáo bộ nhớ theo bước trước khi cân nhắc tăng máy. Bản cũ tiếp tục phục vụ nếu build không READY; không chạy lại migration.

## Kết quả patch

`npm run build` với đúng hai file đổi, trên clone `c3e6c971`: đỉnh 6,89/8 GiB, exit 0, `oom_kill=0`; TypeScript 34,1s; PWA đạt; 94 dòng route khớp baseline. ESLint `next.config.ts`, `verify:utf8`, `git diff --check` đạt. Chờ duyệt push `main`.

Log và lệnh đo local: `C:/Users/Admin/AppData/Local/Temp/mood-build-memory.KN9qRr/` (`probe.sh`, `*.log`, `*.tsv`).
