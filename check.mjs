// فاحص الحزمة: node check.mjs
// يفحص الإعدادات، منطق ساعات العمل، كل روابط الصور والخطوط والخريطة، ثم العرض على 390 بكسل عبر Chrome أو Edge.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const files = ["index.html", "restaurant.html", "salon.html"];
let bad = 0;
const report = (ok, text) => { if (!ok) bad++; console.log(ok ? "✓" : "✗", text); };

const pages = files.map(file => {
  const html = readFileSync(new URL(file, import.meta.url), "utf8");
  const C = new Function(html.match(/const CONFIG = \{[\s\S]*?\n\};/)[0] + "return CONFIG")();
  return { file, html, C };
});

for (const { file, html, C } of pages) {
  const missing = [...html.matchAll(/data-(?:t|list)="([^"]+)"/g)].map(m => m[1]).filter(p => p.split(".").reduce((o, k) => o?.[k], C) === undefined);
  report(!missing.length, `${file}: كل النصوص موجودة في CONFIG ${missing}`);
  report(C.hours.length === 7, `${file}: سبعة أيام عمل`);

  const { isOpen, clock } = new Function(html.match(/\/\* hours:start \*\/[\s\S]*?\/\* hours:end \*\//)[0] + "return { isOpen, clock }")();
  const week = Array.from({ length: 7 }, (_, i) => i === 4 ? { from: "12:00", to: "02:00" } : i === 6 ? { from: "" } : { from: "09:00", to: "21:00" });
  assert.equal(isOpen(week, 4, 23 * 60), true);   // الخميس 11 مساءً
  assert.equal(isOpen(week, 5, 60), true);        // الجمعة 1 صباحاً: امتداد الخميس
  assert.equal(isOpen(week, 5, 120), false);      // الجمعة 2 صباحاً: أُغلق
  assert.equal(isOpen(week, 6, 720), false);      // يوم إغلاق
  assert.equal(isOpen(week, 0, 540), true);       // لحظة الافتتاح
  assert.equal(isOpen(week, 0, 1260), false);     // لحظة الإغلاق
  assert.equal(clock(1440), "12 منتصف الليل");
  assert.equal(clock(750), "12:30 ظهراً");
  report(true, `${file}: منطق ساعات العمل`);
}

// العنوان والوصف الثابتان (لمعاينة الروابط) نسخة من CONFIG
for (const { file, html, C } of pages)
  report(html.includes(`<title>${C.name} | ${C.tagline}</title>`) && html.includes(`<meta name="description" content="${C.description}">`), `${file}: العنوان والوصف يطابقان CONFIG`);

// مواعيد الصالون بساعة ثابتة: الأربعاء 2026-12-23
{
  const { html, C } = pages.find(p => p.file === "salon.html");
  const code = html.match(/\/\* hours:start \*\/[\s\S]*?\/\* hours:end \*\//)[0] + html.match(/const dayAt = [\s\S]*?(?=const val = )/)[0];
  let t = { utc: Date.UTC(2026, 11, 23), mins: 15 * 60 };
  const slotsFor = new Function("C", "now", `const today = now(); ${code} return slotsFor`)(C, () => t);
  assert.equal(C.booking.daysAhead, 7);
  assert.deepEqual(slotsFor(0, 60), [16, 17, 18, 19, 20, 21].map(h => h * 60)); // اليوم: بعد الثالثة وحتى الإغلاق
  assert.equal(slotsFor(1, 60)[0], 720);         // الخميس من الافتتاح
  assert.equal(slotsFor(1, 150).at(-1), 21 * 60); // الخدمة الطويلة تنتهي قبل الإغلاق
  assert.deepEqual(slotsFor(3, 60), []);         // السبت مغلق
  t = { utc: Date.UTC(2026, 11, 24), mins: 13 * 60 }; // الصفحة بقيت مفتوحة لليوم التالي
  assert.deepEqual(slotsFor(0, 60), []);
  assert.equal(slotsFor(1, 60)[0], 14 * 60);
  report(true, "salon.html: مواعيد الحجز");
}

const urls = new Set();
for (const { html, C } of pages) {
  for (const m of html.matchAll(/https:\/\/images\.unsplash\.com\/photo-[\w-]+/g)) urls.add(m[0] + "?auto=format&fit=crop&w=300&q=60");
  urls.add(html.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/)[0].replaceAll("&amp;", "&"));
  urls.add(`https://maps.google.com/maps?q=${encodeURIComponent(C.mapQuery)}&hl=ar&z=15&output=embed`);
}
await Promise.all([...urls].map(async url => {
  const status = await fetch(url).then(r => r.status, e => e.message);
  report(status === 200, `${status} ${url}`);
}));

const browser = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean)
  .flatMap(d => [join(d, "Google/Chrome/Application/chrome.exe"), join(d, "Microsoft/Edge/Application/msedge.exe")]).find(p => existsSync(p));
if (!browser) report(false, "لم يُعثر على Chrome أو Edge: افحص عرض 390 يدوياً");
else {
  // إطار بعرض 390 لأن نافذة Chrome نفسها قد لا تصغر إلى هذا الحد
  const dir = mkdtempSync(join(tmpdir(), "pack-check-"));
  const trap = "<script>window.errs=[];addEventListener('error',e=>e.message&&errs.push(e.message))</script>";
  for (const { file, html } of pages) {
    const doc = html.replace("<head>", "<head>" + trap).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const harness = join(dir, file);
    writeFileSync(harness, `<!DOCTYPE html><meta charset="utf-8"><iframe width="390" height="844" srcdoc="${doc}"></iframe><pre id="out"></pre><script>
      setTimeout(() => { const w = frames[0], d = w.document.documentElement;
        document.getElementById("out").textContent = "RESULT" + JSON.stringify({ over: d.scrollWidth - d.clientWidth, errs: w.errs, off: w.document.querySelectorAll("img.off").length }) + "END"; }, 8000)</script>`);
    const dom = execFileSync(browser, ["--headless=new", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`, "--virtual-time-budget=20000", "--dump-dom", pathToFileURL(harness).href], { encoding: "utf8", maxBuffer: 1e8, timeout: 90000, stdio: ["ignore", "pipe", "ignore"] });
    const found = dom.match(/RESULT(\{.*?\})END/g)?.at(-1);
    if (!found) { report(false, `${file}: لم يكتمل فحص العرض`); continue; }
    const r = JSON.parse(found.slice(6, -3));
    report(r.over <= 0 && !r.errs.length && !r.off, `${file}: عرض 390، تمرير أفقي زائد ${r.over}، أخطاء [${r.errs}]، صور متعذرة ${r.off}`);
  }
}

console.log(bad ? `\nعدد المشكلات: ${bad}` : "\nكل الفحوص ناجحة");
process.exitCode = bad ? 1 : 0;
