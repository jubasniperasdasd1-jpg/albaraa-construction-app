/* فحص تحديثات تطبيق مكتب البراء عبر إصدارات GitHub المنشورة. */
(function () {
  'use strict';
  const OWNER = 'jubasniperasdasd1-jpg';
  const REPO = 'albaraa-construction-app';
  const API = 'https://api.github.com/repos/' + OWNER + '/' + REPO + '/releases/latest';
  let releaseAssetUrl = '';
  let checking = false;

  function versionNumber(value) {
    const m = String(value || '').match(/(\d+)$/);
    return m ? Number(m[1]) : 0;
  }

  function setStatus(message) {
    const el = document.getElementById('app-update-status');
    if (el) el.textContent = message;
  }

  function showUpdate(versionName, currentVersion, releaseNotes) {
    const notes = (Array.isArray(releaseNotes) ? releaseNotes : [])
      .map(x => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 7);
    const escapeNote = value => value.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const notesHtml = notes.length
      ? '<div style="margin-top:16px;text-align:right"><div style="font-size:13px;font-weight:900;color:#fbbf24;margin-bottom:8px">ما الجديد في هذا الإصدار؟</div><ul id="albaraa-update-notes-list" style="margin:0;padding:0 18px 0 0;color:#e2e8f0;font-size:12px;line-height:1.85">' + notes.map((x, i) => '<li style="padding-right:2px;margin:2px 0;' + (i >= 3 ? 'display:none;' : '') + '">' + escapeNote(x) + '</li>').join('') + '</ul>' + (notes.length > 3 ? '<button id="albaraa-update-notes-toggle" type="button" aria-expanded="false" style="margin-top:7px;padding:6px 10px;border:1px solid rgba(245,158,11,.35);border-radius:9px;background:rgba(245,158,11,.09);color:#fbbf24;font-family:inherit;font-size:11px;font-weight:800;cursor:pointer">رؤية المزيد (' + (notes.length - 3) + ')</button>' : '') + '</div>'
      : '<div style="margin-top:16px;padding:12px;border-radius:12px;background:rgba(15,23,42,.65);color:#cbd5e1;font-size:12px;text-align:right">تحسينات عامة وإصلاحات لرفع استقرار التطبيق.</div>';
    if (document.getElementById('albaraa-update-overlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'albaraa-update-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(2,6,23,.78);backdrop-filter:blur(7px);font-family:Cairo,Tajawal,sans-serif';
    overlay.innerHTML =
      '<section role="dialog" aria-modal="true" aria-labelledby="albaraa-update-title" style="width:100%;max-width:410px;max-height:calc(100dvh - 36px);display:flex;flex-direction:column;overflow:hidden;border:1px solid rgba(245,158,11,.38);border-radius:24px;background:linear-gradient(145deg,#17243a,#0f172a 72%);color:#f8fafc;box-shadow:0 24px 80px rgba(0,0,0,.5)">' +
        '<div style="padding:20px 22px 12px;text-align:center;min-height:0;overflow-y:auto;overscroll-behavior:contain">' +
          '<div style="width:66px;height:66px;margin:0 auto 15px;border-radius:22px;display:flex;align-items:center;justify-content:center;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.3);font-size:30px">↻</div>' +
          '<div style="font-size:11px;font-weight:800;letter-spacing:.08em;color:#fbbf24;margin-bottom:7px">مكتب البراء للمقاولات</div>' +
          '<h2 id="albaraa-update-title" style="font-size:20px;line-height:1.5;font-weight:900;margin:0 0 7px">يتوفر إصدار جديد من التطبيق</h2>' +
          '<p style="font-size:13px;color:#cbd5e1;margin:0">هناك تحديث جديد جاهز للتنزيل والاستفادة من التحسينات.</p>' +
          '<div style="margin-top:17px;padding:12px 14px;border:1px solid rgba(148,163,184,.18);border-radius:14px;background:rgba(15,23,42,.65);display:flex;justify-content:space-between;gap:12px;font-size:12px">' +
            '<span style="color:#94a3b8">الإصدار الحالي</span><strong style="color:#e2e8f0">' + currentVersion + '</strong>' +
          '</div>' +
          '<div style="margin-top:8px;padding:12px 14px;border:1px solid rgba(245,158,11,.22);border-radius:14px;background:rgba(245,158,11,.07);display:flex;justify-content:space-between;gap:12px;font-size:12px">' +
            '<span style="color:#cbd5e1">الإصدار الجديد</span><strong style="color:#fbbf24">' + versionName + '</strong>' +
          '</div>' +
          notesHtml +
        '</div>' +
        '<div style="padding:0 22px 15px"><div style="height:7px;overflow:hidden;border-radius:99px;background:#334155"><div id="albaraa-update-progress" style="height:100%;width:0;background:#f59e0b;transition:width .18s"></div></div><div id="albaraa-update-progress-text" style="font-size:10px;color:#cbd5e1;text-align:center;margin-top:7px" aria-live="polite">سيتم تنزيل التحديث مباشرة إلى جهازك</div></div>' +
        '<div style="display:flex;gap:9px;padding:0 22px 22px">' +
          '<button id="albaraa-update-download" style="flex:1;background:#f59e0b;color:#111827;border:0;border-radius:13px;padding:13px 12px;font-weight:900;font-family:inherit;font-size:13px;cursor:pointer">تحديث الآن</button>' +
          '<button id="albaraa-update-later" style="padding:13px 18px;background:#263449;color:#f8fafc;border:1px solid #475569;border-radius:13px;font-weight:800;font-family:inherit;font-size:13px;cursor:pointer">لاحقاً</button>' +
        '</div>' +
        '<p style="font-size:10px;color:#94a3b8;text-align:center;margin:-10px 18px 17px">سيتم تثبيت التحديث بموافقتك، ولن تُحذف بياناتك عند التحديث المتوافق.</p>' +
      '</section>';
    document.body.appendChild(overlay);
    const notesToggle = document.getElementById('albaraa-update-notes-toggle');
    if (notesToggle) {
      notesToggle.addEventListener('click', () => {
        const expanded = notesToggle.getAttribute('aria-expanded') === 'true';
        const items = overlay.querySelectorAll('#albaraa-update-notes-list li');
        items.forEach((item, index) => { if (index >= 3) item.style.display = expanded ? 'none' : 'list-item'; });
        notesToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        notesToggle.textContent = expanded ? 'رؤية المزيد (' + (notes.length - 3) + ')' : 'عرض أقل';
      });
    }
    document.getElementById('albaraa-update-later').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
    document.getElementById('albaraa-update-download').addEventListener('click', async event => {
      const button = event.currentTarget;
      if (!releaseAssetUrl || button.disabled) return;
      const progress = document.getElementById('albaraa-update-progress');
      const progressText = document.getElementById('albaraa-update-progress-text');
      if (!window.AlBaraaUpdater || typeof window.AlBaraaUpdater.downloadAndInstall !== 'function') {
        const message = 'هذه النسخة لا تحتوي على مكوّن التحديث الداخلي بعد. يلزم تثبيت هذا الإصدار يدوياً مرة واحدة؛ بعد ذلك ستتمكن من تنزيل التحديثات من داخل التطبيق.';
        setStatus(message);
        if (progressText) progressText.textContent = message;
        button.textContent = 'تنزيل الإصدار التأسيسي';
        button.disabled = false;
        button.style.opacity = '1';
        let link = document.getElementById('albaraa-update-manual-link');
        if (!link && progressText) {
          link = document.createElement('a');
          link.id = 'albaraa-update-manual-link';
          link.href = releaseAssetUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = 'فتح ملف APK للتثبيت اليدوي';
          link.style.cssText = 'display:inline-block;margin-top:8px;color:#fbbf24;font-weight:800;text-decoration:underline';
          progressText.appendChild(document.createElement('br'));
          progressText.appendChild(link);
        }
        return;
      }
      button.disabled = true;
      button.style.opacity = '.65';
      button.textContent = 'جارٍ تنزيل التحديث...';
      try {
        await window.AlBaraaUpdater.downloadAndInstall(releaseAssetUrl, percent => {
          if (progress) progress.style.width = percent + '%';
          if (progressText) progressText.textContent = 'تم تنزيل ' + percent + '%';
          button.textContent = percent >= 100 ? 'جارٍ فتح مُثبّت Android...' : 'جارٍ التنزيل ' + percent + '%';
        });
        button.textContent = 'تم فتح مُثبّت التحديث';
        if (progressText) progressText.textContent = 'وافق على التثبيت في نافذة Android لإكمال التحديث.';
      } catch (error) {
        const message = String(error && error.message || error || 'خطأ غير معروف');
        const visibleError = 'تعذر إكمال التحديث: ' + message;
        setStatus(visibleError);
        if (progressText) progressText.textContent = visibleError + ' — يمكنك الضغط على إعادة المحاولة بعد معالجة السبب.';
        button.disabled = false;
        button.style.opacity = '1';
        button.textContent = 'إعادة المحاولة';
      }
    });
  }

  async function check(manual) {
    if (checking) return;
    checking = true;
    if (manual) setStatus('جارٍ التحقق من أحدث إصدار...');
    try {
      const [versionResponse, releaseResponse] = await Promise.all([
        fetch('app-version.json', { cache: 'no-store' }),
        fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })
      ]);
      if (!versionResponse.ok || !releaseResponse.ok) {
        if (manual) setStatus('تعذر الاتصال بخدمة التحديث. حاول لاحقاً.');
        return;
      }
      const local = await versionResponse.json();
      const release = await releaseResponse.json();
      const remoteCode = versionNumber(release.tag_name);
      const localCode = Number(local.versionCode || 0);
      if (!remoteCode || remoteCode <= localCode) {
        if (manual) setStatus('تطبيقك محدث إلى آخر إصدار ✓');
        return;
      }
      const asset = (release.assets || []).find(x => x.name === 'app-release.apk');
      if (!asset || !asset.browser_download_url) {
        if (manual) setStatus('وُجد إصدار أحدث، لكن ملف التحديث غير متاح حالياً.');
        return;
      }
      releaseAssetUrl = asset.browser_download_url;
      setStatus('يتوفر تحديث جديد: ' + String(release.name || release.tag_name || 'إصدار أحدث'));
      const releaseNotes = String(release.body || '')
        .split(/\r?\n/)
        .map(line => line.replace(/^\s*[-*•]\s*/, '').trim())
        .filter(line => line && !/^#/.test(line) && !/^رقم البناء:/.test(line) && !/^تحديث تطبيق مكتب البراء/.test(line));
      showUpdate(
        String(release.name || release.tag_name || 'إصدار أحدث').replace(/[<>]/g, ''),
        String(local.versionName || local.versionCode || 'الحالي').replace(/[<>]/g, ''),
        releaseNotes
      );
    } catch (e) {
      if (manual) setStatus('تعذر فحص التحديث بسبب الاتصال. يستمر التطبيق بالعمل بشكل طبيعي.');
      // فشل فحص التحديث لا يؤثر في تشغيل التطبيق أو العمل دون إنترنت.
    } finally {
      checking = false;
    }
  }

  window.AlbaraaUpdateCheck = { checkNow: () => check(true) };

  document.addEventListener('DOMContentLoaded', () => {
    const start = () => check(false);
    if (document.readyState === 'complete') setTimeout(start, 2500);
    else window.addEventListener('load', () => setTimeout(start, 2500), { once: true });
  });
})();
