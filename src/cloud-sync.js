/* Al-Baraa cloud sync: full JSON snapshot, owner-only RLS, optimistic concurrency. */
(function () {
  'use strict';
  const CONFIG_KEY = 'albaraa_supabase_config_v1';
  const META_KEY = 'albaraa_cloud_sync_meta_v1';
  const $ = id => document.getElementById(id);
  let client = null, user = null, organizationId = null, revision = 0;
  let remoteUpdatedAt = null, armed = false, busy = false, timer = null;
  let statusText = 'لم يتم ربط الحساب السحابي بعد.';
  let statusKind = 'muted';

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }
  function config() {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'); }
    catch (_) { return null; }
  }
  function isPublicKey(key) {
    if (key.startsWith('sb_publishable_')) return true;
    if (!key.startsWith('eyJ')) return false;
    try {
      const part = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
      return payload.role === 'anon';
    } catch (_) { return false; }
  }
  function syncMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || 'null'); }
    catch (_) { return null; }
  }
  async function saveSyncMeta(payload) {
    try {
      const digest = await fingerprint(payload);
      localStorage.setItem(META_KEY, JSON.stringify({ organizationId, revision, fingerprint: digest }));
    } catch (_) {}
  }
  async function fingerprint(payload) {
    const raw = JSON.stringify(payload);
    try {
      if (window.crypto && crypto.subtle && window.TextEncoder) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    let hash = 2166136261;
    for (let i = 0; i < raw.length; i++) { hash ^= raw.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return 'fnv-' + (hash >>> 0).toString(16);
  }
  function setStatus(message, kind) {
    statusText = message;
    statusKind = kind || 'muted';
    const box = $('cloud-sync-status');
    if (box) {
      const colors = { ok:'text-emerald-300', warn:'text-amber-300', error:'text-rose-300', muted:'text-slate-300' };
      box.className = 'text-xs leading-6 ' + (colors[statusKind] || colors.muted);
      box.textContent = statusText;
    }
    const rev = $('cloud-sync-revision');
    if (rev) rev.textContent = revision ? ('نسخة السحابة رقم ' + revision + (remoteUpdatedAt ? ' · آخر تحديث ' + new Date(remoteUpdatedAt).toLocaleString('ar') : '')) : 'لا توجد نسخة سحابية بعد.';
  }
  function render() {
    const root = $('cloud-sync-panel');
    if (!root) return;
    const cfg = config();
    root.innerHTML = `
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-white">☁️ المزامنة السحابية الآمنة</h3>
          <span class="text-[10px] rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-sky-200">Supabase</span>
        </div>
        <p class="text-[11px] leading-5 text-slate-400">أدخل رابط مشروع Supabase ومفتاح النشر العام (Publishable / anon) فقط. لا تضع service_role أو أي مفتاح سري هنا. كلمة المرور لا تُحفظ داخل إعدادات التطبيق.</p>
        <div class="grid gap-2">
          <label class="text-[11px] text-slate-300">رابط مشروع Supabase</label>
          <input id="cloud-project-url" type="url" autocomplete="url" placeholder="https://YOUR-PROJECT.supabase.co" value="${esc(cfg && cfg.url || '')}" class="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white" />
          <label class="text-[11px] text-slate-300">مفتاح النشر العام</label>
          <input id="cloud-public-key" type="password" autocomplete="off" placeholder="sb_publishable_..." value="${esc(cfg && cfg.key || '')}" class="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white" />
          <button onclick="AlBaraaCloud.saveConfig()" class="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold">حفظ إعدادات الاتصال</button>
        </div>
        <div class="border-t border-slate-700 pt-3 space-y-2">
          <label class="text-[11px] text-slate-300">البريد الإلكتروني لحساب المالك</label>
          <input id="cloud-email" type="email" autocomplete="username" placeholder="البريد الإلكتروني" class="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white" />
          <label class="text-[11px] text-slate-300">كلمة مرور حساب Supabase Auth</label>
          <input id="cloud-password" type="password" autocomplete="current-password" placeholder="كلمة المرور" class="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2.5 text-sm text-white" />
          <div class="flex flex-wrap gap-2">
            <button onclick="AlBaraaCloud.signIn()" class="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">تسجيل الدخول</button>
            <button onclick="AlBaraaCloud.requestPasswordReset()" class="px-3 py-2 rounded-xl bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold">نسيت كلمة المرور؟</button>
            <button onclick="AlBaraaCloud.signOut()" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-200 text-xs font-bold">تسجيل الخروج</button>
          </div>
        </div>
        <div class="rounded-xl border border-slate-700 bg-slate-900/70 p-3 space-y-2">
          <div id="cloud-sync-status" class="text-xs leading-6 text-slate-300">${esc(statusText)}</div>
          <div id="cloud-sync-revision" class="text-[10px] text-slate-400">${revision ? 'نسخة السحابة رقم ' + revision : 'لا توجد نسخة سحابية بعد.'}</div>
          <div class="flex flex-wrap gap-2">
            <button onclick="AlBaraaCloud.uploadLocal()" class="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold">رفع بيانات هذا الجهاز</button>
            <button onclick="AlBaraaCloud.pullRemote()" class="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold">استعادة بيانات السحابة</button>
            <button onclick="AlBaraaCloud.refresh()" class="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold">تحديث الحالة</button>
          </div>
        </div>
        <p class="text-[10px] leading-5 text-amber-200/80">عند اكتشاف تعديل أحدث من جهاز آخر، تتوقف الكتابة التلقائية بدلاً من الكتابة فوقه. استخدم الاستعادة أو راجع البيانات قبل رفع نسخة هذا الجهاز. تبقى البيانات المحلية محفوظة عند انقطاع الإنترنت.</p>
      </div>`;
    setStatus(statusText, statusKind);
  }
  function friendly(error) {
    const msg = String(error && (error.message || error.details || error) || '');
    if (/SNAPSHOT_REVISION_CONFLICT|40001/i.test(msg)) return 'توجد نسخة أحدث على السحابة من جهاز آخر. أوقفنا الرفع التلقائي لحماية التعديلات؛ حدّث الحالة ثم اختر الاستعادة أو الرفع يدوياً.';
    if (/app_snapshots|save_app_snapshot|schema cache|does not exist/i.test(msg)) return 'جداول المزامنة غير جاهزة. نفّذ ملف الترحيل 202612240001_cloud_snapshots.sql في SQL Editor داخل Supabase ثم أعد المحاولة.';
    if (/Invalid login|invalid_credentials|Email not confirmed/i.test(msg)) return 'تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور وتأكيد البريد في Supabase Auth.';
    if (/Failed to fetch|NetworkError|fetch/i.test(msg)) return 'تعذّر الاتصال بالسحابة. تحقق من الإنترنت ورابط المشروع ثم أعد المحاولة.';
    return msg.slice(0, 260) || 'حدث خطأ غير متوقع.';
  }
  function makeClient() {
    const cfg = config();
    if (!cfg || !cfg.url || !cfg.key) throw new Error('أدخل رابط Supabase ومفتاح النشر العام أولاً.');
    if (!window.supabase || typeof window.supabase.createClient !== 'function') throw new Error('مكتبة Supabase المحلية غير موجودة. أعد بناء التطبيق بعد تحديثه.');
    if (!client) client = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    return client;
  }
  async function bootstrap() {
    const c = makeClient();
    const session = await c.auth.getSession();
    user = session.data && session.data.session && session.data.session.user || null;
    if (!user) {
      organizationId = null; armed = false; revision = 0;
      setStatus('إعداد الاتصال محفوظ. سجّل الدخول بحساب المالك للمتابعة.', 'warn');
      return;
    }
    const orgResult = await c.from('organizations').select('id,name').eq('owner_id', user.id).maybeSingle();
    if (orgResult.error) throw orgResult.error;
    const org = orgResult.data;
    if (!org || org.name !== 'مكتب البراء للمقاولات') {
      organizationId = null; armed = false; revision = 0;
      user = null;
      // لا نُبقي جلسة حساب غير مالك محفوظة على الجهاز.
      await c.auth.signOut();
      if (!org) {
        throw new Error('هذا الحساب غير مرتبط بمؤسسة مالكة. تم تسجيل خروجه من الخدمة السحابية دون إنشاء مؤسسة أو تغيير أي بيانات.');
      }
      throw new Error('هذا الحساب مرتبط بمؤسسة مختلفة، لذلك تم تسجيل خروجه من الخدمة السحابية.');
    }
    organizationId = org.id;
    await refresh();
  }
  async function refresh() {
    const c = makeClient();
    if (!user || !organizationId) await bootstrap();
    if (!organizationId) return;
    const result = await c.from('app_snapshots')
      .select('revision,updated_at')
      .eq('organization_id', organizationId)
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) {
      revision = 0; remoteUpdatedAt = null; armed = false;
      setStatus('تم ربط حساب المالك. لا توجد نسخة سحابية بعد؛ ارفع بيانات هذا الجهاز لأول مرة بعد مراجعتها.', 'ok');
    } else {
      revision = Number(result.data.revision) || 0;
      remoteUpdatedAt = result.data.updated_at;
      const meta = syncMeta();
      if (meta && meta.organizationId === organizationId && Number(meta.revision) === revision) {
        armed = true;
        const localPayload = window.AlBaraaAppBridge.exportBackup();
        if (meta.fingerprint !== await fingerprint(localPayload)) {
          setStatus('تم العثور على تعديلات محلية لم تُرفع بعد. ستتم مزامنتها تلقائياً مع الحفاظ على رقم النسخة.', 'warn');
          scheduleSync();
        } else {
          setStatus('الحساب متصل وهذا الجهاز متزامن مع السحابة.', 'ok');
        }
      } else {
        armed = false;
        setStatus('توجد نسخة سحابية محفوظة، لكن رقمها يختلف عن آخر نسخة معروفة على هذا الجهاز. اختر الاستعادة أو الرفع اليدوي بعد مراجعة البيانات.', 'warn');
      }
    }
  }
  async function saveConfig() {
    const url = ($('cloud-project-url')?.value || '').trim().replace(/\/$/, '');
    const key = ($('cloud-public-key')?.value || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
      setStatus('رابط المشروع غير صالح. استخدم عنوان مشروع Supabase الرسمي بصيغة https://…supabase.co.', 'error'); return;
    }
    if (!key || /service_role|secret/i.test(key) || !isPublicKey(key)) {
      setStatus('المفتاح غير مقبول. استخدم Publishable key أو anon public key فقط، ولا تستخدم service_role أو Secret key.', 'error'); return;
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ url, key }));
    client = null; user = null; organizationId = null; armed = false; revision = 0;
    setStatus('تم حفظ إعدادات الاتصال على هذا الجهاز. سجّل الدخول للمتابعة.', 'ok');
    render();
  }
  async function signIn() {
    try {
      if (busy) return;
      busy = true; setStatus('جارٍ تسجيل الدخول والتحقق من حساب المالك…', 'muted');
      const c = makeClient();
      const email = ($('cloud-email')?.value || '').trim();
      const password = $('cloud-password')?.value || '';
      if (!email || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');
      const result = await c.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      user = result.data.user;
      await bootstrap();
      if ($('cloud-password')) $('cloud-password').value = '';
      render();
    } catch (e) { setStatus(friendly(e), 'error'); }
    finally { busy = false; }
  }
  function lockCloudStatus(message, kind) {
    const box = $('lock-cloud-status');
    if (!box) return;
    box.textContent = message;
    box.className = 'min-h-5 text-xs leading-5 ' + (kind === 'error' ? 'text-rose-300' : kind === 'ok' ? 'text-emerald-300' : 'text-slate-300');
  }
  async function signInFromLock(emailValue, passwordValue) {
    try {
      if (busy) return;
      const email = String(emailValue || '').trim();
      const password = String(passwordValue || '');
      if (!email || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');
      busy = true;
      lockCloudStatus('جارٍ التحقق من حساب المالك…', 'muted');
      const c = makeClient();
      const result = await c.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      user = result.data.user;
      await bootstrap();
      const pass = $('lock-cloud-password');
      if (pass) pass.value = '';
      lockCloudStatus('تم التحقق من حساب المالك والاتصال بالسحابة بنجاح.', 'ok');
      if (window.AlBaraaLocalLock) window.AlBaraaLocalLock.unlock();
    } catch (e) {
      lockCloudStatus(friendly(e), 'error');
    } finally { busy = false; }
  }
  async function requestPasswordResetFromLock(emailValue) {
    try {
      if (busy) return;
      const email = String(emailValue || '').trim().toLowerCase();
      if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
        throw new Error('أدخل البريد الإلكتروني المسجل أولاً.');
      }
      const c = makeClient();
      busy = true;
      lockCloudStatus('جارٍ طلب رسالة استعادة كلمة المرور…', 'muted');
      const result = await c.auth.resetPasswordForEmail(email);
      if (result.error) throw result.error;
      lockCloudStatus('إذا كان البريد مسجلاً، ستصلك رسالة لاستعادة كلمة المرور. افتح الرسالة واتبع الرابط.', 'ok');
    } catch (e) {
      lockCloudStatus(friendly(e), 'error');
    } finally { busy = false; }
  }
  async function requestPasswordReset() {
    try {
      if (busy) return;
      const email = ($('cloud-email')?.value || '').trim().toLowerCase();
      if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
        throw new Error('أدخل البريد الإلكتروني المسجل أولاً.');
      }
      const c = makeClient();
      busy = true;
      setStatus('جارٍ طلب رسالة استعادة كلمة المرور…', 'muted');
      const result = await c.auth.resetPasswordForEmail(email);
      if (result.error) throw result.error;
      setStatus('إذا كان البريد مسجلاً، ستصلك رسالة لاستعادة كلمة المرور. افتح الرسالة واتبع الرابط. لا تشارك رابط الاستعادة مع أي شخص.', 'ok');
    } catch (e) {
      setStatus(friendly(e), 'error');
    } finally { busy = false; }
  }
  async function signOut() {
    try {
      if (client) {
        const r = await client.auth.signOut();
        if (r.error) throw r.error;
      }
      user = null; organizationId = null; revision = 0; armed = false;
      setStatus('تم تسجيل الخروج. بقيت بيانات الجهاز محفوظة محلياً.', 'ok');
      render();
    } catch (e) { setStatus(friendly(e), 'error'); }
  }
  async function uploadLocal() {
    try {
      if (busy) return;
      const c = makeClient();
      if (!user || !organizationId) throw new Error('سجّل الدخول أولاً.');
      if (!window.AlBaraaAppBridge) throw new Error('واجهة التطبيق لم تجهز بعد. أعد فتح التطبيق.');
      if (!confirm(revision
        ? 'سيتم استبدال النسخة السحابية الحالية ببيانات هذا الجهاز إذا لم تتغير منذ آخر قراءة. هل راجعت البيانات وتريد المتابعة؟'
        : 'سيتم إنشاء النسخة السحابية الأولى من بيانات هذا الجهاز. تأكد من فحص البيانات وتنزيل نسخة احتياطية قبل المتابعة. متابعة؟')) return;
      busy = true; setStatus('جارٍ تجهيز نسخة محلية والتحقق منها ثم رفعها…', 'muted');
      const payload = window.AlBaraaAppBridge.exportBackup();
      if (!payload || payload.v !== 2 || !payload.projects || typeof payload.projects !== 'object') throw new Error('بنية النسخة المحلية غير صالحة للرفع.');
      const result = await c.rpc('save_app_snapshot', {
        p_organization_id: organizationId,
        p_payload: payload,
        p_expected_revision: revision
      });
      if (result.error) throw result.error;
      const row = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!row || !row.revision) throw new Error('لم يؤكد الخادم حفظ النسخة. أعد تحديث الحالة قبل أي محاولة أخرى.');
      revision = Number(row.revision); remoteUpdatedAt = row.updated_at || new Date().toISOString();
      armed = true; await saveSyncMeta(payload);
      setStatus('تم رفع بيانات التطبيق كاملة بنجاح. المزامنة التلقائية مفعّلة لهذا الجهاز.', 'ok');
    } catch (e) {
      if (/SNAPSHOT_REVISION_CONFLICT|40001/i.test(String(e && e.message))) {
        armed = false;
        try { await refresh(); } catch (_) {}
      }
      setStatus(friendly(e), 'error');
    } finally { busy = false; }
  }
  async function pullRemote() {
    try {
      if (busy) return;
      const c = makeClient();
      if (!user || !organizationId) throw new Error('سجّل الدخول أولاً.');
      const result = await c.from('app_snapshots')
        .select('revision,updated_at,payload')
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('لا توجد نسخة سحابية لاستعادتها. ارفع بيانات الجهاز الأول.');
      if (!confirm('تحذير: ستُستبدل البيانات المحلية على هذا الجهاز بآخر نسخة سحابية، بما فيها جميع المحاضر والورشات. نزّل نسخة محلية احتياطية أولاً. هل تريد المتابعة؟')) return;
      if (!window.AlBaraaAppBridge) throw new Error('واجهة التطبيق لم تجهز بعد.');
      busy = true; armed = false; setStatus('جارٍ التحقق من النسخة السحابية واستعادتها…', 'muted');
      const payload = result.data.payload;
      if (!payload || payload.v !== 2 || !payload.projects || typeof payload.projects !== 'object' || !Object.keys(payload.projects).length) {
        throw new Error('النسخة السحابية لا تجتاز فحص البنية؛ لم تتغير بيانات الجهاز.');
      }
      const restored = window.AlBaraaAppBridge.importBackup(payload);
      if (!restored) throw new Error('تعذّرت استعادة النسخة إلى التخزين المحلي؛ لم نعتمد رقم النسخة السحابية على هذا الجهاز.');
      revision = Number(result.data.revision) || 0;
      remoteUpdatedAt = result.data.updated_at;
      armed = true; saveSyncMeta(payload);
      setStatus('تمت استعادة النسخة السحابية. هذا الجهاز أصبح متزامناً مع النسخة رقم ' + revision + '.', 'ok');
    } catch (e) { setStatus(friendly(e), 'error'); }
    finally { busy = false; }
  }
  async function pushQueued() {
    if (!armed || !user || !organizationId || busy) return;
    busy = true;
    let committed = false;
    try {
      const c = makeClient();
      const payload = window.AlBaraaAppBridge.exportBackup();
      const currentMeta = syncMeta();
      if (currentMeta && currentMeta.organizationId === organizationId &&
          currentMeta.fingerprint === await fingerprint(payload)) return;
      const result = await c.rpc('save_app_snapshot', {
        p_organization_id: organizationId,
        p_payload: payload,
        p_expected_revision: revision
      });
      if (result.error) throw result.error;
      const row = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!row || !row.revision) throw new Error('لم يؤكد الخادم حفظ التغييرات.');
      revision = Number(row.revision); remoteUpdatedAt = row.updated_at || new Date().toISOString();
      await saveSyncMeta(payload);
      committed = true;
      setStatus('تمت مزامنة آخر التعديلات تلقائياً مع السحابة.', 'ok');
    } catch (e) {
      const conflict = /SNAPSHOT_REVISION_CONFLICT|40001/i.test(String(e && e.message));
      armed = !conflict;
      if (conflict) {
        try { await refresh(); } catch (_) {}
      }
      setStatus(friendly(e), 'error');
    } finally {
      busy = false;
      if (committed && armed) {
        try {
          const latest = window.AlBaraaAppBridge.exportBackup();
          const meta = syncMeta();
          if (!meta || meta.fingerprint !== await fingerprint(latest)) scheduleSync();
        } catch (_) {}
      }
    }
  }
  function scheduleSync() {
    if (!armed || !user || !organizationId) return;
    clearTimeout(timer);
    timer = setTimeout(pushQueued, 1800);
  }
  async function init() {
    render();
    const cfg = config();
    if (!cfg) return;
    try {
      makeClient();
      const result = await client.auth.getSession();
      if (result.data && result.data.session) {
        user = result.data.session.user;
        await bootstrap();
      } else setStatus('إعداد الاتصال محفوظ. سجّل الدخول بحساب المالك للمتابعة.', 'warn');
    } catch (e) { setStatus(friendly(e), 'error'); }
  }
  window.AlBaraaCloud = { render, saveConfig, signIn, signInFromLock, requestPasswordReset, requestPasswordResetFromLock, signOut, refresh, uploadLocal, pullRemote, scheduleSync, init };
  window.addEventListener('online', () => {
    if (user && organizationId) {
      if (armed) scheduleSync();
      else refresh().catch(e => setStatus(friendly(e), 'error'));
    } else if (config()) {
      bootstrap().catch(e => setStatus(friendly(e), 'error'));
    }
  });
  window.addEventListener('DOMContentLoaded', init);
})();
