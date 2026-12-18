// يجهّز مجلد www: ينسخ src/index.html ويستبدل روابط الإنترنت (Tailwind والخط ومكتبات PDF) بنسخ محلية
// حتى يعمل التطبيق بدون إنترنت. إذا فشل أي تنزيل يبقى الرابط الأونلاين لذلك الجزء فقط.
import fs from 'node:fs';
import path from 'node:path';

const out = 'www', vend = path.join(out, 'vendor');
fs.mkdirSync(vend, { recursive: true });
let html = fs.readFileSync('src/index.html', 'utf8');
const log = [];

async function fetchTo(url, file) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  fs.writeFileSync(path.join(vend, file), Buffer.from(await r.arrayBuffer()));
}
const copyIf = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

// 1) Tailwind (Play CDN: ملف واحد يعمل بدون إنترنت بعد تحميله)
try {
  await fetchTo('https://cdn.tailwindcss.com/3.4.17', 'tailwind.js');
  html = html.replace('https://cdn.tailwindcss.com/3.4.17', 'vendor/tailwind.js');
  log.push('Tailwind: محلي');
} catch (e) { log.push('Tailwind: بقي أونلاين (' + e.message + ')'); }

// 2) مكتبات PDF
try {
  copyIf('node_modules/html2canvas/dist/html2canvas.min.js', path.join(vend, 'html2canvas.min.js'));
  copyIf('node_modules/jspdf/dist/jspdf.umd.min.js', path.join(vend, 'jspdf.umd.min.js'));
  html = html
    .replace('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'vendor/html2canvas.min.js')
    .replace('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'vendor/jspdf.umd.min.js');
  log.push('PDF: محلي');
} catch (e) { log.push('PDF: بقي أونلاين (' + e.message + ')'); }

// 3) خط Cairo
try {
  const src = 'node_modules/@fontsource/cairo', dst = path.join(vend, 'cairo');
  fs.cpSync(path.join(src, 'files'), path.join(dst, 'files'), { recursive: true });
  const weights = [400, 600, 700, 800, 900];
  weights.forEach(w => copyIf(path.join(src, `${w}.css`), path.join(dst, `${w}.css`)));
  html = html
    .replace(/<link rel="preconnect"[^>]*>\s*/g, '')
    .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, weights.map(w => `<link rel="stylesheet" href="vendor/cairo/${w}.css">`).join('\n  '));
  log.push('الخط: محلي');
} catch (e) { log.push('الخط: بقي أونلاين (' + e.message + ')'); }

fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('تم تجهيز www\n - ' + log.join('\n - '));
