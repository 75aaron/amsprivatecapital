/* AMS Private Capital · almacenamiento.
   Sin config.js: modo dispositivo (datos en este navegador, con código de acceso).
   Con config.js: Supabase (cuenta, base de datos en la nube y sincronización).
   Expone window.claude.use(name) con la misma interfaz que usa la app:
   use('db') → {collection(c).doc(id).set/delete, collection(c).onSnapshot}
   use('downloads') → {save({filename,data})} */
(function () {
  const cfg = window.AMS_CONFIG || {};
  const COLS = ['trades', 'flows', 'memos', 'marks', 'navs', 'letters', 'orders', 'settings'];
  let client = null, userP = null;

  const cloud = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  window.AMS_CLOUD = cloud;
  /* La librería de Supabase solo se descarga en modo nube: en modo dispositivo la app arranca sin red */
  function loadSb() {
    if (window.supabase) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
      s.onload = res; s.onerror = () => rej(err('unavailable', 'No se pudo descargar el módulo de la nube'));
      document.head.appendChild(s);
    });
  }

  function sb() {
    if (!client) {
      if (!window.supabase || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    }
    return client;
  }

  const css = `
  #amsAuth{position:fixed;inset:0;z-index:50;display:grid;place-items:center;background:#000;color:#fff;font:15px/1.5 Inter,system-ui,sans-serif;padding:20px}
  #amsAuth .box{width:min(400px,100%);display:grid;gap:14px}
  #amsAuth h1{font:800 30px/1.1 'Inter Tight',sans-serif;margin:8px 0 0;color:#fff}
  #amsAuth p{margin:0;color:#8b96a8}
  #amsAuth label{display:grid;gap:6px;font:600 12.5px Inter;color:#8b96a8}
  #amsAuth input{font:16px Inter;background:#161617;color:#fff;border:1px solid #161617;border-radius:12px;padding:10px 12px;min-height:46px}
  #amsAuth input:focus{outline:0;border-color:#fff}
  #amsAuth button{font:600 15px Inter;border-radius:99px;min-height:50px;cursor:pointer;border:0;background:#161617;color:#fff}
  #amsAuth button.p{background:#fff;border-color:#fff;color:#000}
  #amsAuth .msg{min-height:22px;font-size:14px;color:#f5b453}
  #amsAuth small{color:#5f6a7c;font-size:12px}`;

  function loginScreen() {
    return new Promise(resolve => {
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      const d = document.createElement('div'); d.id = 'amsAuth';
      d.innerHTML = `<form class="box" novalidate>
        <svg width="72" height="72" style="color:#fff" viewBox="0 0 64 64" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="32" cy="32" r="30.2" stroke-width="1.5"/><circle cx="32" cy="32" r="27" stroke-width=".7"/><circle cx="32" cy="32" r="23.6" stroke-width=".9" stroke-dasharray=".9 2.05"/><path d="M32 5.2v7.4M32 51.4v7.4" stroke-width="1"/><path d="M20.4 43.6V24.4M43.6 43.6V24.4" stroke-width="3.1"/><path d="M20.4 24.4L32 40.2l11.6-15.8" stroke-width="1.6" stroke-linejoin="miter"/><path d="M17.2 43.6h6.4M40.4 43.6h6.4M17.6 24.4h4.4M42 24.4h4.4" stroke-width="1.3"/><path d="M32 22.2v25.6" stroke-width=".9"/><g fill="currentColor" stroke="none"><path d="M32 13.6l1.15 2.6 2.8.25-2.12 1.85.64 2.75L32 19.6l-2.47 1.45.64-2.75-2.12-1.85 2.8-.25z"/><circle cx="32" cy="47.2" r="1"/></g></svg>
        <h1>AMS Private Capital</h1><p>Acceso privado del gestor.</p>
        <label>Correo electrónico<input type="email" id="aEmail" autocomplete="username" required></label>
        <label>Contraseña<input type="password" id="aPass" autocomplete="current-password" required minlength="8"></label>
        <div class="msg" id="aMsg" role="status"></div>
        <button class="p" type="submit" id="aGo">Entrar</button>
        <button type="button" id="aNew">Crear la cuenta del gestor</button>
        <small>Conexión cifrada. Tus datos solo son accesibles con tu cuenta.</small></form>`;
      document.body.appendChild(d);
      const msg = t => { d.querySelector('#aMsg').textContent = t; };
      const vals = () => [d.querySelector('#aEmail').value.trim(), d.querySelector('#aPass').value];
      d.querySelector('form').addEventListener('submit', async ev => {
        ev.preventDefault(); const [email, password] = vals();
        if (!email || password.length < 8) { msg('Introduce tu correo y una contraseña de al menos 8 caracteres.'); return; }
        msg('Entrando…');
        const { data, error } = await sb().auth.signInWithPassword({ email, password });
        if (error) { msg(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : error.message); return; }
        d.remove(); resolve(data.user);
      });
      d.querySelector('#aNew').addEventListener('click', async () => {
        const [email, password] = vals();
        if (!email || password.length < 8) { msg('Escribe tu correo y una contraseña de al menos 8 caracteres.'); return; }
        msg('Creando cuenta…');
        const { data, error } = await sb().auth.signUp({ email, password });
        if (error) { msg(/not allowed|disabled/i.test(error.message) ? 'El registro está cerrado: este acceso es solo para el gestor.' : error.message); return; }
        if (data.session) { d.remove(); resolve(data.user); }
        else msg('Revisa tu correo y confirma la cuenta; después entra con tu contraseña.');
      });
    });
  }

  function currentUser() {
    if (userP) return userP;
    userP = (async () => {
      const c = sb(); if (!c) return null;
      const { data } = await c.auth.getSession();
      const u = data.session ? data.session.user : await loginScreen();
      const lo = document.getElementById('logout');
      if (lo) { lo.hidden = false; lo.onclick = async () => { await c.auth.signOut(); location.reload(); }; }
      return u;
    })();
    return userP;
  }

  const err = (code, message) => ({ code, message });
  const clean = d => { const o = {}; for (const k in d) if (k[0] !== '_' && k !== 'id' && d[k] !== undefined) o[k] = d[k]; return o; };

  function makeDb(user) {
    const c = sb(), listeners = {};
    const meta = { fromCache: false, hasPendingWrites: false };
    async function load(col) {
      const { data, error } = await c.from('docs').select('id,data,created_at').eq('col', col);
      if (error) throw err('unavailable', error.message);
      const docs = data.map(r => { const body = Object.freeze({ ...r.data, _recordedAt: r.created_at }); return { id: r.id, exists: true, data: () => body, metadata: meta }; });
      return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] };
    }
    async function refresh(col) {
      const ls = listeners[col]; if (!ls || !ls.length) return;
      try { const s = await load(col); ls.forEach(l => l.next(s)); } catch (e) { ls.forEach(l => l.error && l.error(e)); }
    }
    const refreshAll = () => Object.keys(listeners).forEach(refresh);
    c.channel('ams-docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'owner=eq.' + user.id },
      p => { const col = (p.new && p.new.col) || (p.old && p.old.col); col ? refresh(col) : refreshAll(); }).subscribe();
    addEventListener('focus', refreshAll);
    setInterval(() => { if (document.visibilityState === 'visible') refreshAll(); }, 60000);
    const check = (col, id) => { if (!COLS.includes(col)) throw new TypeError('Colección no válida: ' + col); if (id != null && !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(id)) throw new TypeError('Id no válido'); };
    return {
      collection(col) {
        check(col);
        return {
          path: col,
          doc(id) {
            check(col, id);
            return {
              id, path: col + '/' + id,
              async set(data) {
                const { error } = await c.from('docs').upsert({ owner: user.id, col, id, data: clean(data) }, { onConflict: 'owner,col,id' });
                if (error) throw err(/exceed|quota/i.test(error.message) ? 'quota_exceeded' : 'invalid_argument', error.message);
                refresh(col);
              },
              async delete() {
                const { error } = await c.from('docs').delete().eq('col', col).eq('id', id);
                if (error) throw err('invalid_argument', error.message);
                refresh(col);
              }
            };
          },
          onSnapshot(next, error) {
            const l = { next, error }; (listeners[col] = listeners[col] || []).push(l);
            load(col).then(next, e => error && error(e));
            return () => { listeners[col] = listeners[col].filter(x => x !== l); };
          }
        };
      }
    };
  }


  /* ===== Modo dispositivo: los datos viven en este navegador ===== */
  /* Cuentas en este dispositivo: cada una con sus propios datos, su código y su huella.
     La primera cuenta usa las mismas claves de siempre (ams:v1:…), así que los datos que ya tenías no se mueven.
     Las demás guardan todo bajo ams:acc:<id>:… Cambiar de cuenta recarga la app con la otra cuenta. */
  const RG = 'ams:accounts', NEWK = 'ams:accnew';
  const reg = () => { try { const r = JSON.parse(localStorage.getItem(RG) || 'null'); if (r && Array.isArray(r.list) && r.list.some(a => a.id === 'main')) return r; } catch {} return { cur: 'main', list: [{ id: 'main', name: '', at: '' }] }; };
  const regSave = r => { try { localStorage.setItem(RG, JSON.stringify(r)); } catch {} };
  const AP = id => id === 'main' ? '' : 'ams:acc:' + id + ':';
  const lkOf = id => id === 'main' ? 'ams:v1:' : AP(id) + 'v1:';
  const ACC = (r => r.cur && r.list.some(a => a.id === r.cur) ? r.cur : null)(reg());
  const accName = a => { if (a && a.name) return a.name; if (a && a.id === 'main') { try { const m = ((JSON.parse(localStorage.getItem('ams:v1:settings') || '{}').main || {}).d || {}).manager; if (m && m.trim()) return m.trim(); } catch {} return 'Mi cuenta'; } return 'Cuenta'; };
  const accIni = n => (String(n || '').trim().split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('') || 'A').toUpperCase();
  const accHasPin = id => { const x = localStorage.getItem(lkOf(id) + '_pin'); return !!x && x !== 'none'; };
  const escH = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* al salir de una cuenta, la próxima vez se pide su código aunque no haya pasado el tiempo */
  const accLock = id => { try { localStorage.setItem(lkOf(id) + '_pinseen', '0'); } catch {} };
  const accOpen = id => { const r = reg(); if (ACC) accLock(ACC); accLock(id); r.cur = id; regSave(r); location.reload(); };
  const accAdd = name => { const r = reg(), id = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); r.list.push({ id, name: String(name || '').trim().slice(0, 40) || 'Cuenta ' + (r.list.length + 1), at: new Date().toISOString() }); regSave(r); try { localStorage.setItem(NEWK, id); } catch {} accOpen(id); };
  const LK = lkOf(ACC || 'main');
  const lget = c => { try { return JSON.parse(localStorage.getItem(LK + c) || '{}'); } catch { return {}; } };
  const lput = (c, o) => { try { localStorage.setItem(LK + c, JSON.stringify(o)); } catch (e) { throw err('quota_exceeded', 'Almacenamiento del navegador lleno'); } };
  function audit(action, col, id, before, after) {
    try { const a = JSON.parse(localStorage.getItem(LK + '_audit') || '[]'); a.push({ at: new Date().toISOString(), action, col, id, before, after }); localStorage.setItem(LK + '_audit', JSON.stringify(a.slice(-5000))); } catch {}
  }
  function makeLocalDb() {
    const listeners = {}, meta = { fromCache: false, hasPendingWrites: false };
    const snap = col => { const o = lget(col); const docs = Object.entries(o).map(([id, r]) => { const body = Object.freeze({ ...r.d, _recordedAt: r.at }); return { id, exists: true, data: () => body, metadata: meta }; }); return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] }; };
    const refresh = col => (listeners[col] || []).forEach(l => setTimeout(() => l.next(snap(col))));
    addEventListener('storage', e => { if (e.key && e.key.startsWith(LK)) refresh(e.key.slice(LK.length)); });
    const check = (col, id) => { if (!COLS.includes(col)) throw new TypeError('Colección no válida: ' + col); if (id != null && !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(id)) throw new TypeError('Id no válido'); };
    const VK = ['void', 'voidReason', 'voidAt'], strip = d => { const c = { ...d }; VK.forEach(k => delete c[k]); return JSON.stringify(Object.keys(c).sort().map(k => [k, c[k]])); };
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
    return {
      collection(col) {
        check(col);
        return {
          path: col,
          doc(id) {
            check(col, id);
            return {
              id, path: col + '/' + id,
              async set(data) {
                const o = lget(col), old = o[id], d = clean(data);
                if (col === 'trades' && old) {
                  if (strip(old.d) !== strip(d)) throw err('permission-denied', 'Una operación registrada no se puede editar: anúlala y registra otra.');
                  if (old.d.void && VK.some(k => JSON.stringify(old.d[k]) !== JSON.stringify(d[k]))) throw err('permission-denied', 'Esta operación ya está anulada.');
                }
                o[id] = { d, at: old ? old.at : new Date().toISOString() }; lput(col, o); audit(old ? 'update' : 'insert', col, id, old ? old.d : null, d); refresh(col);
              },
              async delete() {
                if (col === 'trades') throw err('permission-denied', 'Las operaciones no se pueden borrar: anúlalas con un motivo.');
                const o = lget(col); if (o[id]) { audit('delete', col, id, o[id].d, null); delete o[id]; lput(col, o); } refresh(col);
              }
            };
          },
          onSnapshot(next, error) {
            const l = { next, error }; (listeners[col] = listeners[col] || []).push(l);
            setTimeout(() => next(snap(col)));
            return () => { listeners[col] = listeners[col].filter(x => x !== l); };
          }
        };
      }
    };
  }

  /* Código de acceso (bloqueo de pantalla; no cifra los datos) */
  const PK = LK + '_pin', LOCK_MS = 5 * 60 * 1000;
  async function hash(pin) {
    const salt = localStorage.getItem(PK + 'salt') || (() => { const s = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem(PK + 'salt', s); return s; })();
    const txt = salt + ':' + pin;
    if (crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
    let h = 0; for (const c of txt) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'x' + h;
  }
  const pinCss = `
  #amsPin{position:fixed;inset:0;z-index:60;background:#000;color:#fff;font:16px/1.4 Inter,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:18px;overflow-y:auto;padding:calc(28px + env(safe-area-inset-top)) 24px calc(20px + env(safe-area-inset-bottom))}
  #amsPin .ptop{display:grid;justify-items:center;gap:10px;text-align:center;margin-top:auto}
  #amsPin h1{font:700 24px 'Inter Tight',Inter,sans-serif;margin:10px 0 0}
  #amsPin p{margin:0;color:#8e8e93;font-size:15px;max-width:28ch}
  #amsPin .dots{display:flex;gap:18px;margin:12px 0 0}
  #amsPin .dots i{display:block;width:14px;height:14px;border-radius:50%;border:1.5px solid #8e8e93;background:transparent}
  #amsPin .dots i.on{background:#fff;border-color:#fff}
  #amsPin .dots.bad{animation:sh .35s}
  @keyframes sh{25%{transform:translateX(-10px)}75%{transform:translateX(10px)}}
  #amsPin .pad{display:grid;grid-template-columns:repeat(3,72px);gap:12px 26px;margin-bottom:auto}
  #amsPin .pad button{width:72px;height:72px;border-radius:50%;border:0;background:#161617;color:#fff;font:500 28px 'Inter Tight',Inter;cursor:pointer}
  #amsPin .pad button:active{background:#2a2a2c}
  #amsPin .pad .x{background:none;font-size:15px;color:#8e8e93}
  #amsPin .skip{background:none;border:0;color:#8e8e93;font:500 14px Inter;margin-top:6px;cursor:pointer;min-height:44px}
  #amsPin .skip.bio{display:inline-flex;align-items:center;gap:8px;color:#fff;padding:0 14px}
  #amsPin .fpb{display:grid;place-items:center;width:96px;height:96px;border-radius:50%;background:#161617;color:#fff}
  #amsPin.offer p{max-width:34ch;line-height:1.45}
  #amsPin .pbtn{display:grid;gap:4px;width:100%;max-width:340px;margin-bottom:auto}
  #amsPin .pri{min-height:52px;border-radius:99px;border:0;background:#fff;color:#000;font:600 16px Inter,system-ui,sans-serif;cursor:pointer}
  #amsPin .pri:disabled{opacity:.55}
  #amsPin .pacc{display:inline-flex;align-items:center;gap:8px;margin-top:6px;padding:5px 14px 5px 5px;border-radius:99px;border:0;background:#161617;color:#fff;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;min-height:40px}
  #amsPin .pacc span{color:#8e8e93;font-weight:500;margin-left:2px}
  #amsPin .pacc i,#amsPin .acc i{display:grid;place-items:center;border-radius:50%;background:#fff;color:#000;font:700 12px 'Inter Tight',Inter,sans-serif;font-style:normal;flex:none;width:30px;height:30px}
  #amsPin .accl{display:grid;gap:10px;width:100%;max-width:360px;margin-bottom:auto}
  #amsPin .acc{display:flex;align-items:center;gap:14px;min-height:68px;padding:10px 16px;border-radius:18px;border:0;background:#161617;color:#fff;font:600 16px Inter,system-ui,sans-serif;text-align:left;cursor:pointer;width:100%}
  #amsPin .acc:active{background:#2a2a2c}
  #amsPin .acc i{width:44px;height:44px;font-size:15px}
  #amsPin .acc small{display:block;color:#8e8e93;font:500 13px Inter,system-ui,sans-serif;margin-top:2px}
  #amsPin .acc.add i{background:#2a2a2c;color:#fff;font:400 24px Inter,system-ui,sans-serif}
  #amsPin .accn{display:grid;gap:8px;color:#8e8e93;font:600 13px Inter,system-ui,sans-serif}
  #amsPin .accn input{font:16px Inter,system-ui,sans-serif;background:#161617;color:#fff;border:1px solid #2a2a2c;border-radius:14px;padding:12px 14px;min-height:52px}
  #amsPin .accn input:focus{outline:0;border-color:#fff}
  #amsPin.accs .ptop{margin-top:auto}
  @media (prefers-reduced-motion:reduce){#amsPin .dots.bad{animation:none}}`;
  /* Huella o cara: una llave de acceso (WebAuthn) guardada en el propio dispositivo.
     El sistema comprueba la huella o la cara y firma un reto aleatorio; aquí solo se verifica esa firma con la clave pública.
     La huella nunca llega a la app. El código de 4 dígitos sigue valiendo siempre. */
  const BK = PK + 'bio', WK = PK + 'wait', SK = PK + 'seen', NK = PK + 'bioNo';
  const WAITS = [0, 5 * 60 * 1000, 60 * 60 * 1000, 24 * 60 * 60 * 1000];
  const getWait = () => { const v = localStorage.getItem(WK); return v != null && WAITS.includes(+v) ? +v : LOCK_MS; };
  const seen = () => { try { localStorage.setItem(SK, String(Date.now())); } catch {} };
  const ua = navigator.userAgent, IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const [BIO, BIOT] = IOS ? ['Face ID o Touch ID', 'Face ID o Touch ID'] : /Android/.test(ua) ? ['huella', 'tu huella'] : /Macintosh/.test(ua) ? ['Touch ID', 'Touch ID'] : /Windows/.test(ua) ? ['Windows Hello', 'Windows Hello'] : ['huella', 'tu huella'];
  const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ub64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
  const bioGet = () => { try { const o = JSON.parse(localStorage.getItem(BK) || 'null'); return o && o.id ? o : null; } catch { return null; } };
  let bioAv = null, bioAvNow = false, AUTH = 0, authEnd = 0;
  const bioAvail = () => bioAv || (bioAv = (async () => { try { bioAvNow = !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { bioAvNow = false; } return bioAvNow; })());
  const authed = p => { AUTH++; return p.finally(() => { AUTH--; authEnd = Date.now() + 2500; }); };
  /* create y get se llaman sin nada asíncrono antes: Safari solo los deja dentro del toque del usuario */
  function bioSetup() {
    return authed(navigator.credentials.create({ publicKey: {
      rp: { name: 'AMS Private Capital' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'AMS · ' + accName(reg().list.find(a => a.id === ACC)), displayName: 'AMS · ' + accName(reg().list.find(a => a.id === ACC)) },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged', requireResidentKey: false },
      timeout: 60000, attestation: 'none'
    } }).then(c => {
      if (!c) throw new Error('none');
      const r = c.response; let spki = null, alg = -7;
      try { spki = r.getPublicKey ? r.getPublicKey() : null; alg = r.getPublicKeyAlgorithm ? r.getPublicKeyAlgorithm() : -7; } catch {}
      localStorage.setItem(BK, JSON.stringify({ id: b64u(c.rawId), pk: spki ? b64u(spki) : '', alg, at: new Date().toISOString() }));
      localStorage.removeItem(NK); bioAvNow = true;
      return true;
    }));
  }
  function der2raw(s) {
    let i = 2; if (s[1] & 0x80) i += s[1] & 0x7f;
    const part = () => { if (s[i++] !== 2) throw new Error('der'); const n = s[i++]; let v = s.slice(i, i + n); i += n; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
    const r = part(), t = part(), o = new Uint8Array(64); o.set(r); o.set(t, 32); return o;
  }
  function bioCheck() {
    const b = bioGet(); if (!b) return Promise.resolve(false);
    const ch = crypto.getRandomValues(new Uint8Array(32));
    return authed(navigator.credentials.get({ publicKey: { challenge: ch, allowCredentials: [{ type: 'public-key', id: ub64(b.id) }], userVerification: 'required', timeout: 60000 } }).then(async a => {
      if (!a || b64u(a.rawId) !== b.id) return false;
      const r = a.response, cdj = new Uint8Array(r.clientDataJSON), ad = new Uint8Array(r.authenticatorData);
      const cd = JSON.parse(new TextDecoder().decode(cdj));
      if (cd.type !== 'webauthn.get' || cd.challenge !== b64u(ch) || cd.origin !== location.origin) return false;
      if ((ad[32] & 5) !== 5) return false; /* presencia y verificación del usuario */
      if (!crypto.subtle) return true;
      const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
      if (rp.some((x, i) => x !== ad[i])) return false;
      if (!b.pk || (b.alg !== -7 && b.alg !== -257)) return true;
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', cdj)), data = new Uint8Array(ad.length + 32); data.set(ad); data.set(h, ad.length);
      const sig = new Uint8Array(r.signature);
      if (b.alg === -257) { const k = await crypto.subtle.importKey('spki', ub64(b.pk), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']); return crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, sig, data); }
      const k = await crypto.subtle.importKey('spki', ub64(b.pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, der2raw(sig), data);
    }));
  }
  const FP = s => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${s > 30 ? 1.1 : 1.7}" stroke-linecap="round" aria-hidden="true"><path d="M6.2 4.9A9 9 0 0 1 18.4 5.6"/><path d="M3.6 9.6a9 9 0 0 1 1.3-2.9"/><path d="M20.1 8.2a9 9 0 0 1 .9 4"/><path d="M5.4 18.6A12 12 0 0 0 6.6 13.2V12a5.4 5.4 0 0 1 9.7-3.3"/><path d="M17.3 11.1a5 5 0 0 1 .1 1v1.3a15 15 0 0 1-.7 4.5"/><path d="M9.4 20.6A14 14 0 0 0 10.2 13.2V12a1.8 1.8 0 0 1 3.6 0v1.2a17 17 0 0 1-1.7 7.6"/><path d="M14.6 21a19 19 0 0 0 .9-3.1"/></svg>`;
  bioAvail();
  const MARK = `<svg width="72" height="72" style="color:#fff" viewBox="0 0 64 64" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="32" cy="32" r="30.2" stroke-width="1.5"/><circle cx="32" cy="32" r="27" stroke-width=".7"/><circle cx="32" cy="32" r="23.6" stroke-width=".9" stroke-dasharray=".9 2.05"/><path d="M32 5.2v7.4M32 51.4v7.4" stroke-width="1"/><path d="M20.4 43.6V24.4M43.6 43.6V24.4" stroke-width="3.1"/><path d="M20.4 24.4L32 40.2l11.6-15.8" stroke-width="1.6" stroke-linejoin="miter"/><path d="M17.2 43.6h6.4M40.4 43.6h6.4M17.6 24.4h4.4M42 24.4h4.4" stroke-width="1.3"/><path d="M32 22.2v25.6" stroke-width=".9"/><g fill="currentColor" stroke="none"><path d="M32 13.6l1.15 2.6 2.8.25-2.12 1.85.64 2.75L32 19.6l-2.47 1.45.64-2.75-2.12-1.85 2.8-.25z"/><circle cx="32" cy="47.2" r="1"/></g></svg>`;
  function pinScreen(mode) {
    return new Promise(resolve => {
      if (!document.getElementById('amsPinCss')) { const st = document.createElement('style'); st.id = 'amsPinCss'; st.textContent = pinCss; document.head.appendChild(st); }
      const d = document.createElement('div'); d.id = 'amsPin'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Código de acceso');
      let code = '', first = null, step = mode, busy = false;
      const bio = mode === 'unlock' && !!bioGet();
      const T = { unlock: ['Introduce tu código', bio ? `Entra con ${BIOT}${BIOT.includes(' o ') ? ',' : ''} o con tu código.` : 'Tus datos están guardados en este dispositivo.'], create: ['Crea tu código de acceso', '4 dígitos para abrir la app. Tus datos se guardan solo en este dispositivo.'], confirm: ['Repite el código', 'Para confirmar.'] };
      d.innerHTML = `<div class="ptop">${MARK}
        <h1 id="pinT"></h1><p id="pinS" aria-live="polite"></p>${accLine()}<div class="dots" id="pinD">${'<i></i>'.repeat(4)}</div></div>
        <div><div class="pad">${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}<span></span><button type="button" data-n="0">0</button><button type="button" class="x" data-n="del" aria-label="Borrar">Borrar</button></div>
        ${mode === 'create' ? '<div style="text-align:center"><button type="button" class="skip" id="pinSkip">Ahora no</button></div>' : bio ? `<div style="text-align:center"><button type="button" class="skip bio" id="pinBio">${FP(18)}Usar ${BIO}</button></div>` : ''}</div>`;
      document.body.appendChild(d);
      const dots = d.querySelector('#pinD');
      const paint = () => { d.querySelector('#pinT').textContent = T[step][0]; d.querySelector('#pinS').textContent = T[step][1]; dots.querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < code.length)); };
      const say = t => { const s = d.querySelector('#pinS'); if (s) s.textContent = t; };
      const bad = () => { dots.classList.remove('bad'); void dots.offsetWidth; dots.classList.add('bad'); try { navigator.vibrate && navigator.vibrate(60); } catch {} };
      const done = () => { d.remove(); removeEventListener('keydown', kb); removeEventListener('focus', onF); seen(); resolve(); };
      /* después de entrar con el código: ofrece la huella una vez, si el dispositivo la tiene */
      async function offer() {
        removeEventListener('keydown', kb);
        let ok = false; try { ok = !bioGet() && !localStorage.getItem(NK) && await bioAvail(); } catch {}
        if (!ok) return done();
        d.classList.add('offer');
        d.innerHTML = `<div class="ptop"><span class="fpb">${FP(54)}</span><h1>¿Entrar con ${BIOT}?</h1><p id="pinS" aria-live="polite">Así no tendrás que teclear el código. El ${IOS || /Android/.test(ua) ? 'móvil' : 'dispositivo'} te pedirá guardar una llave de acceso para esta app: acéptala. La app nunca ve tu huella ni tu cara, lo comprueba el propio ${IOS || /Android/.test(ua) ? 'móvil' : 'dispositivo'}. Tu código sigue valiendo.</p></div>
          <div class="pbtn"><button type="button" class="pri" id="bioYes">Activar ${BIO}</button><button type="button" class="skip" id="bioNo">Ahora no</button></div>`;
        d.querySelector('#bioYes').onclick = ev => { const b = ev.currentTarget; b.disabled = true;
          bioSetup().then(() => done()).catch(() => { b.disabled = false; b.textContent = 'Probar otra vez'; say('No se activó. Puedes probar otra vez, o hacerlo más tarde en Perfil → Entrar con ' + BIO + '.'); }); };
        d.querySelector('#bioNo').onclick = () => { try { localStorage.setItem(NK, '1'); } catch {} done(); };
      }
      async function tryBio(manual) {
        if (busy || !bio || !d.isConnected) return; busy = true;
        try { if (await bioCheck()) return done(); if (manual) say('No se ha podido comprobar. Prueba otra vez o usa tu código.'); }
        catch (e) { if (manual && e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') say('Aquí no se puede usar ' + BIOT + '. Usa tu código.'); }
        finally { busy = false; }
      }
      function onF() { removeEventListener('focus', onF); setTimeout(() => tryBio(false), 250); }
      async function full() {
        if (step === 'unlock') { if (await hash(code) === localStorage.getItem(PK)) return offer(); code = ''; bad(); paint(); return; }
        if (step === 'create') { first = code; code = ''; step = 'confirm'; paint(); return; }
        if (code === first) { localStorage.setItem(PK, await hash(code)); return offer(); }
        code = ''; first = null; step = 'create'; bad(); paint();
      }
      const press = n => { if (n === 'del') code = code.slice(0, -1); else if (code.length < 4) code += n; paint(); if (code.length === 4) setTimeout(full, 120); };
      const kb = e => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
      addEventListener('keydown', kb);
      d.addEventListener('click', e => { if (e.target.closest('#pinAcc')) { const r = reg(); r.cur = null; regSave(r); return location.reload(); } if (e.target.closest('#pinBio')) return tryBio(true); const b = e.target.closest('[data-n]'); if (b) press(b.dataset.n); });
      const sk = d.querySelector('#pinSkip'); if (sk) sk.onclick = () => { localStorage.setItem(PK, 'none'); done(); };
      paint();
      /* la huella se pide sola al abrir; si el navegador no lo deja sin un toque, queda el botón */
      if (bio) { if (document.visibilityState === 'visible' && document.hasFocus()) setTimeout(() => tryBio(false), 300); else addEventListener('focus', onF); }
    });
  }
  function accLine() {
    const r = reg(); if (r.list.length < 2) return '';
    const n = accName(r.list.find(a => a.id === ACC));
    return `<button type="button" class="pacc" id="pinAcc" aria-label="Cuenta ${escH(n)}. Cambiar de cuenta"><i>${escH(accIni(n))}</i>${escH(n)}<span>Cambiar</span></button>`;
  }
  /* pantalla para elegir cuenta: al cerrar sesión, o con varias cuentas y ninguna abierta */
  function accScreen() {
    return new Promise(() => {
      if (!document.getElementById('amsPinCss')) { const st = document.createElement('style'); st.id = 'amsPinCss'; st.textContent = pinCss; document.head.appendChild(st); }
      const d = document.createElement('div'); d.id = 'amsPin'; d.className = 'accs'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Elegir cuenta');
      const list = () => { const r = reg();
        d.innerHTML = `<div class="ptop">${MARK}<h1>¿Qué cuenta abres?</h1><p>Cada cuenta tiene sus propios datos, su código y su huella.</p></div>
        <div class="accl">${r.list.map(a => { const n = accName(a); return `<button type="button" class="acc" data-acc="${escH(a.id)}"><i>${escH(accIni(n))}</i><span>${escH(n)}<small>${accHasPin(a.id) ? 'Pide su código' : 'Sin código'}</small></span></button>`; }).join('')}
        <button type="button" class="acc add" id="accNew"><i>+</i><span>Añadir otra cuenta<small>Con sus datos aparte, para importar otra cuenta</small></span></button></div>`; };
      const form = () => {
        d.innerHTML = `<div class="ptop">${MARK}<h1>Nueva cuenta</h1><p>Tendrá sus propios datos, su código y su huella. Después importas su archivo de Trade Republic.</p></div>
        <form class="accl" id="accF" novalidate><label class="accn">Nombre de la cuenta<input id="accName" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="Por ejemplo: Ahorro familiar"></label>
        <button class="pri" type="submit">Crear cuenta</button><button type="button" class="skip" id="accBack">Volver</button></form>`;
        d.querySelector('#accF').onsubmit = e => { e.preventDefault(); accAdd(d.querySelector('#accName').value); };
        d.querySelector('#accBack').onclick = list;
        setTimeout(() => d.querySelector('#accName').focus(), 50);
      };
      d.addEventListener('click', e => { const a = e.target.closest('[data-acc]'); if (a) return accOpen(a.dataset.acc); if (e.target.closest('#accNew')) form(); });
      list(); document.body.appendChild(d);
    });
  }
  async function gate() {
    const p = localStorage.getItem(PK), ago = Date.now() - (+localStorage.getItem(SK) || 0);
    if (!p) await pinScreen('create');
    else if (p !== 'none') { if (ago >= 0 && ago < getWait()) seen(); else await pinScreen('unlock'); }
    let hiddenAt = 0;
    const locked = () => !!document.getElementById('amsPin'), hasPin = () => { const x = localStorage.getItem(PK); return !!x && x !== 'none'; };
    document.addEventListener('visibilitychange', () => {
      if (!hasPin() || locked()) return;
      /* el aviso de la huella del sistema puede ocultar la página un momento: eso no cuenta como salir */
      if (AUTH || Date.now() < authEnd) { hiddenAt = 0; return; }
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); seen(); }
      else { if (hiddenAt && Date.now() - hiddenAt > getWait()) pinScreen('unlock'); hiddenAt = 0; }
    });
    addEventListener('pagehide', () => { if (hasPin() && !locked()) seen(); });
    setInterval(() => { if (hasPin() && !locked() && document.visibilityState === 'visible') seen(); }, 30000);
    const lo = document.getElementById('logout');
    if (lo) { lo.hidden = false; lo.textContent = 'Bloquear'; lo.onclick = () => { if (locked()) return; if (hasPin()) { try { localStorage.setItem(SK, '0'); } catch {} pinScreen('unlock'); } else pinScreen('create'); }; }
    window.AMS_MODE_LABEL = 'Guardado en este dispositivo';
  }
  window.AMS_LOCK = Object.freeze({
    label: BIO, labelT: BIOT, waits: WAITS,
    has: () => { const x = localStorage.getItem(PK); return !!x && x !== 'none'; },
    bio: () => !!bioGet(), avail: bioAvail, availNow: () => bioAvNow,
    setup: bioSetup, off: () => { try { localStorage.removeItem(BK); } catch {} },
    wait: getWait, setWait: ms => { if (WAITS.includes(ms)) try { localStorage.setItem(WK, String(ms)); } catch {} }
  });

  if (!cloud) window.AMS_ACC = Object.freeze({
    cur: ACC, main: ACC === 'main',
    key: k => AP(ACC || 'main') + k,
    name: () => accName(reg().list.find(a => a.id === ACC)),
    ini: n => accIni(n),
    list: () => reg().list.map(a => ({ id: a.id, name: accName(a), ini: accIni(accName(a)), cur: a.id === ACC, main: a.id === 'main', pin: accHasPin(a.id) })),
    rename: n => { const r = reg(), a = r.list.find(x => x.id === ACC); if (!a) return; a.name = String(n || '').trim().slice(0, 40); regSave(r); },
    add: accAdd, open: accOpen,
    logout: () => { const r = reg(); if (ACC) accLock(ACC); r.cur = null; regSave(r); location.reload(); },
    remove: () => { if (!ACC || ACC === 'main') return; const p = AP(ACC), ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(p)) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); const r = reg(); r.list = r.list.filter(a => a.id !== ACC); r.cur = null; regSave(r); location.reload(); },
    fresh: () => { try { return localStorage.getItem(NEWK) === ACC; } catch { return false; } },
    clearFresh: () => { try { localStorage.removeItem(NEWK); } catch {} }
  });

  /* App instalable y sin conexión */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) dispatchEvent(new Event('ams-update')); });
    addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
      /* busca versión nueva cada vez que vuelves a la app */
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
    }).catch(() => {}));
  }

  const downloads = {
    async save({ filename, data }) {
      const type = /\.csv$/.test(filename) ? 'text/csv' : /\.json$/.test(filename) ? 'application/json' : /\.html$/.test(filename) ? 'text/html' : 'application/octet-stream';
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return { status: 'saved' };
    }
  };

  let dbP = null;
  window.claude = Object.freeze({
    use: async name => {
      if (name === 'downloads') return downloads;
      if (name !== 'db') return null;
      if (!cloud) {
        dbP = dbP || (ACC ? gate().then(makeLocalDb) : accScreen());
        return dbP;
      }
      dbP = dbP || loadSb().then(currentUser).then(u => u ? makeDb(u) : null);
      return dbP;
    }
  });
})();
