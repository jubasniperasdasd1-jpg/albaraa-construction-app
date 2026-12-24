/* فحص تحديثات تطبيق مكتب البراء عبر إصدارات GitHub المنشورة. */
(function () {
  'use strict';
  const OWNER = 'jubasniperasdasd1-jpg';
  const REPO = 'albaraa-construction-app';
  const API = 'https://api.github.com/repos/' + OWNER + '/' + REPO + '/releases/latest';
  let releaseAssetUrl = '';

  function versionNumber(value) {
    const m = String(value || '').match(/(?:^|\\.)?(\\d+)$/);
    return m ? Number(m[1]) : 0;
  }

  function showUpdate(versionName) {
    if (document.getElementById('albaraa-update-banner')) return;
    const box = document.createElement('section');
    box.id = 'albaraa-update-banner';
    box.dir = 'rtl';
    box.style.cssText = 'position:fixed;z-index:10050;left:14px;right:14px;bottom:18px;max-width:560px;margin:auto;padding:16px;border:1px solid rgba(245,158,11,.5);border-radius:18px;background:#111c30;color:#f8fafc;box-shadow:0 12px 40px rgba(0,0,0,.4);font-family:Cairo,Tajawal,sans-serif';
    box.innerHTML = '<div style="font-weight:800;font-size:16px;margin-bottom:5px">يتوفر تحديث جديد لمكتب البراء</div>' +
      '<div style="font-size:13px;color:#cbd5e1;margin-bottom:12px">الإصدار الجديد: ' + versionName + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
      '<button id="albaraa-update-download" style="flex:1;background:#f59e0b;color:#111827;border:0;border-radius:10px;padding:11px 14px;font-weight:800">تنزيل التحديث</button>' +
      '<button id="albaraa-update-later" style="background:#334155;color:#f8fafc;border:0;border-radius:10px;padding:11px 14px">لاحقاً</button></div>' +
      '<div style="font-size:11px;color:#94a3b8;margin-top:9px">بعد التنزيل افتح ملف APK ووافق على تثبيته. لن تُحذف بياناتك عند التحديث المتوافق.</div>';
    document.body.appendChild(box);
    document.getElementById('albaraa-update-later').addEventListener('click', () => box.remove());
    document.getElementById('albaraa-update-download').addEventListener('click', async () => {
      if (!releaseAssetUrl) return;
      const cap = window.Capacitor;
      try {
        if (cap && cap.Plugins && cap.Plugins.Browser) {
          await cap.Plugins.Browser.open({ url: releaseAssetUrl });
        } else {
          window.open(releaseAssetUrl, '_blank');
        }
      } catch (e) {
        window.open(releaseAssetUrl, '_blank');
      }
    });
  }

  async function check() {
    try {
      const [versionResponse, releaseResponse] = await Promise.all([
        fetch('app-version.json', { cache: 'no-store' }),
        fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
      ]);
      if (!versionResponse.ok || !releaseResponse.ok) return;
      const local = await versionResponse.json();
      const release = await releaseResponse.json();
      const remoteCode = versionNumber(release.tag_name);
      const localCode = Number(local.versionCode || 0);
      if (!remoteCode || remoteCode <= localCode) return;
      const asset = (release.assets || []).find(x => x.name === 'app-release.apk');
      if (!asset || !asset.browser_download_url) return;
      releaseAssetUrl = asset.browser_download_url;
      showUpdate(String(release.name || release.tag_name || 'إصدار أحدث').replace(/[<>]/g, ''));
    } catch (e) {
      // فشل فحص التحديث لا يؤثر في تشغيل التطبيق أو العمل دون إنترنت.
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const start = () => check();
    if (document.readyState === 'complete') setTimeout(start, 2500);
    else window.addEventListener('load', () => setTimeout(start, 2500), { once: true });
  });
})();
