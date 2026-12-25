// يجهّز مجلد www: ينسخ src/index.html ويستبدل روابط الإنترنت (Tailwind والخط ومكتبات PDF) بنسخ محلية.
// يفشل التجهيز إذا تعذّر توفير أي أصل محلي مطلوب، لمنع إصدار APK يعتمد على الإنترنت.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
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
copyIf('node_modules/@supabase/supabase-js/dist/umd/supabase.js', path.join(vend, 'supabase.js'));
copyIf('src/cloud-sync.js', path.join(out, 'cloud-sync.js'));
copyIf('src/update-check.js', path.join(out, 'update-check.js'));

// 5) One-tap Android APK updater runtime (native installer bridge + streamed download).
fs.writeFileSync(path.join(out, 'update-entry.js'), `
import { Filesystem, Directory } from '@capacitor/filesystem';
import { registerPlugin } from '@capacitor/core';
const ApkInstaller = registerPlugin('ApkInstaller');
window.AlBaraaUpdater = {
  downloadAndInstall: async (url, onProgress) => {
    const directory = 'albaraa-updates';
    const path = directory + '/app-release.apk';
    // Create the cache subdirectory explicitly before deleting or downloading the APK.
    try {
      await Filesystem.mkdir({ path: directory, directory: Directory.Cache, recursive: true });
    } catch (mkdirError) {
      // mkdir may report that the directory already exists; accept that only after stat confirms it.
      const existing = await Filesystem.stat({ path: directory, directory: Directory.Cache }).catch(() => null);
      if (!existing || existing.type !== 'directory') {
        throw new Error('تعذر إنشاء مجلد تحديثات التطبيق: ' + String(mkdirError && mkdirError.message || mkdirError));
      }
    }
    try { await Filesystem.deleteFile({ path, directory: Directory.Cache }); } catch (_) {}
    const listener = await Filesystem.addListener('progress', event => {
      if (event && event.contentLength > 0 && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round(event.bytes / event.contentLength * 100)));
      }
    });
    try {
      const downloaded = await Filesystem.downloadFile({
        url, path, directory: Directory.Cache, progress: true, recursive: true
      });
      if (!downloaded || !downloaded.path) throw new Error('لم يتم حفظ ملف التحديث على الجهاز.');
      const savedFile = await Filesystem.stat({ path, directory: Directory.Cache });
      if (savedFile.type !== 'file' || savedFile.size < 1024) {
        throw new Error('اكتمل التنزيل لكن ملف APK غير موجود أو حجمه غير صحيح.');
      }
      if (typeof onProgress === 'function') onProgress(100);
      const permission = await ApkInstaller.canInstallUnknownApps();
      if (!permission || !permission.granted) {
        await ApkInstaller.openInstallUnknownAppsSettings();
        const checked = await ApkInstaller.canInstallUnknownApps();
        if (!checked || !checked.granted) throw new Error('لم يتم السماح بتثبيت التطبيقات من مكتب البراء.');
      }
      await ApkInstaller.installApk({ filePath: downloaded.path });
      return { started: true };
    } finally {
      try { await listener.remove(); } catch (_) {}
    }
  }
};
`);
execFileSync(path.join('node_modules', '.bin', 'esbuild'), [path.join(out, 'update-entry.js'), '--bundle', '--format=iife', '--platform=browser', '--target=es2020', '--outfile=' + path.join(out, 'update-runtime.js')], { stdio: 'inherit' });
fs.rmSync(path.join(out, 'update-entry.js'), { force: true });
log.push('One-tap APK updater runtime: bundled locally');

// 4) Biometric authentication: bundle the Capacitor 6-compatible native plugin for the offline WebView.
fs.writeFileSync(path.join(out, 'biometric-entry.js'), "import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';\nwindow.AlBaraaBiometric = { checkBiometry: () => BiometricAuth.checkBiometry(), authenticate: (options) => BiometricAuth.authenticate(options) };\n");
execFileSync(path.join('node_modules', '.bin', 'esbuild'), [path.join(out, 'biometric-entry.js'), '--bundle', '--format=iife', '--platform=browser', '--target=es2020', '--outfile=' + path.join(out, 'biometric-auth.js')], { stdio: 'inherit' });
fs.rmSync(path.join(out, 'biometric-entry.js'), { force: true });

log.push('Biometric authentication: bundled locally');

// Native Android HTML printing bridge (Android PrintManager + WebView).
fs.writeFileSync(path.join(out, 'print-entry.js'), `import { registerPlugin } from '@capacitor/core';
const HtmlPrint = registerPlugin('HtmlPrint');
window.AlBaraaPrint = { printHtml: (options) => HtmlPrint.printHtml(options) };
`);
execFileSync(path.join('node_modules', '.bin', 'esbuild'), [path.join(out, 'print-entry.js'), '--bundle', '--format=iife', '--platform=browser', '--target=es2020', '--outfile=' + path.join(out, 'print-runtime.js')], { stdio: 'inherit' });
fs.rmSync(path.join(out, 'print-entry.js'), { force: true });
log.push('Native Android HTML print bridge: bundled locally');

// 1) Tailwind: لا نسمح بإصدار APK يعتمد على CDN عند انقطاع الإنترنت.
await fetchTo('https://cdn.tailwindcss.com/3.4.17', 'tailwind.js');
if (!html.includes('https://cdn.tailwindcss.com/3.4.17')) throw new Error('رابط Tailwind غير موجود في ملف الواجهة.');
html = html.replace('https://cdn.tailwindcss.com/3.4.17', 'vendor/tailwind.js');
log.push('Tailwind: محلي');

// 2) مكتبات PDF: موجودة محلياً ضمن dependencies.
copyIf('node_modules/html2canvas/dist/html2canvas.min.js', path.join(vend, 'html2canvas.min.js'));
copyIf('node_modules/jspdf/dist/jspdf.umd.min.js', path.join(vend, 'jspdf.umd.min.js'));
for (const [remote, local] of [
  ['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'vendor/html2canvas.min.js'],
  ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'vendor/jspdf.umd.min.js'],
]) {
  if (!html.includes(remote)) throw new Error(`رابط المكتبة غير موجود في الواجهة: ${remote}`);
  html = html.replace(remote, local);
}
log.push('PDF: محلي');

// 3) خط Cairo: لا نترك Google Fonts شرطاً لعرض التطبيق.
const src = 'node_modules/@fontsource/cairo', dst = path.join(vend, 'cairo');
fs.cpSync(path.join(src, 'files'), path.join(dst, 'files'), { recursive: true });
const weights = [400, 600, 700, 800, 900];
weights.forEach(w => copyIf(path.join(src, `${w}.css`), path.join(dst, `${w}.css`)));
if (!/href="https:\/\/fonts\.googleapis\.com[^>]*"/.test(html)) throw new Error('رابط Google Fonts غير موجود في الواجهة.');
html = html
  .replace(/<link rel="preconnect"[^>]*>\s*/g, '')
  .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, weights.map(w => `<link rel="stylesheet" href="vendor/cairo/${w}.css">`).join('\n  '));
log.push('الخط: محلي');

// تحقق نهائي: لا نكتب نسخة www إن بقيت تبعيات أساسية على CDN.
const requiredLocal = ['vendor/tailwind.js', 'vendor/html2canvas.min.js', 'vendor/jspdf.umd.min.js', 'vendor/supabase.js', 'cloud-sync.js', 'update-check.js', 'update-runtime.js', 'print-runtime.js', 'vendor/cairo/400.css'];
for (const asset of requiredLocal) {
  if (!fs.existsSync(path.join(out, asset))) throw new Error(`ملف محلي أساسي مفقود: ${asset}`);
}
if (/https:\/\/(cdn\.tailwindcss\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com)/.test(html)) {
  throw new Error('بقي رابط CDN أساسي في التطبيق؛ أُلغي تجهيز النسخة لتجنب إصدار APK غير مكتمل دون إنترنت.');
}
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('تم تجهيز www\n - ' + log.join('\n - '));
