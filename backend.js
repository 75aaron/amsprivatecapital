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


  /* ===== Modo dispositivo: sin cuentas, los datos viven en este navegador ===== */
  const LK = 'ams:v1:';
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
  #amsPin h1{font:700 22px 'Inter Tight',Inter,sans-serif;margin:10px 0 0}
  #amsPin p{margin:0;color:#8e8e93;font-size:15px;max-width:28ch}
  #amsPin .dots{display:flex;gap:18px;margin:12px 0 0}
  #amsPin .dots i{display:block;width:14px;height:14px;border-radius:2px;border:1.5px solid #8e8e93;background:transparent}
  #amsPin .dots i.on{background:#ffa028;border-color:#ffa028}
  #amsPin .dots.bad{animation:sh .35s}
  @keyframes sh{25%{transform:translateX(-10px)}75%{transform:translateX(10px)}}
  #amsPin .pad{display:grid;grid-template-columns:repeat(3,72px);gap:12px 26px;margin-bottom:auto}
  #amsPin .pad button{width:72px;height:72px;border-radius:6px;border:1px solid #26282d;background:#0c0d0f;color:#fff;font:500 26px 'JetBrains Mono',ui-monospace,monospace;cursor:pointer}
  #amsPin .pad button:active{background:#ffa028;color:#000}
  #amsPin .pad .x{background:none;border:0;font:500 14px Inter;color:#8e8e93}
  #amsPin .skip{background:none;border:0;color:#8e8e93;font:500 14px Inter;margin-top:6px;cursor:pointer;min-height:44px}
  @media (prefers-reduced-motion:reduce){#amsPin .dots.bad{animation:none}}`;
  function pinScreen(mode) {
    return new Promise(resolve => {
      if (!document.getElementById('amsPinCss')) { const st = document.createElement('style'); st.id = 'amsPinCss'; st.textContent = pinCss; document.head.appendChild(st); }
      const d = document.createElement('div'); d.id = 'amsPin'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Código de acceso');
      let code = '', first = null, step = mode;
      const T = { unlock: ['Introduce tu código', 'Tus datos están guardados en este dispositivo.'], create: ['Crea tu código de acceso', '4 dígitos para abrir la app. Tus datos se guardan solo en este dispositivo.'], confirm: ['Repite el código', 'Para confirmar.'] };
      d.innerHTML = `<div class="ptop"><svg width="72" height="72" style="color:#fff" viewBox="0 0 64 64" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="32" cy="32" r="30.2" stroke-width="1.5"/><circle cx="32" cy="32" r="27" stroke-width=".7"/><circle cx="32" cy="32" r="23.6" stroke-width=".9" stroke-dasharray=".9 2.05"/><path d="M32 5.2v7.4M32 51.4v7.4" stroke-width="1"/><path d="M20.4 43.6V24.4M43.6 43.6V24.4" stroke-width="3.1"/><path d="M20.4 24.4L32 40.2l11.6-15.8" stroke-width="1.6" stroke-linejoin="miter"/><path d="M17.2 43.6h6.4M40.4 43.6h6.4M17.6 24.4h4.4M42 24.4h4.4" stroke-width="1.3"/><path d="M32 22.2v25.6" stroke-width=".9"/><g fill="currentColor" stroke="none"><path d="M32 13.6l1.15 2.6 2.8.25-2.12 1.85.64 2.75L32 19.6l-2.47 1.45.64-2.75-2.12-1.85 2.8-.25z"/><circle cx="32" cy="47.2" r="1"/></g></svg>
        <h1 id="pinT"></h1><p id="pinS"></p><div class="dots" id="pinD">${'<i></i>'.repeat(4)}</div></div>
        <div><div class="pad">${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}<span></span><button type="button" data-n="0">0</button><button type="button" class="x" data-n="del" aria-label="Borrar">Borrar</button></div>
        ${mode === 'create' ? '<div style="text-align:center"><button type="button" class="skip" id="pinSkip">Ahora no</button></div>' : ''}</div>`;
      document.body.appendChild(d);
      const dots = d.querySelector('#pinD');
      const paint = () => { d.querySelector('#pinT').textContent = T[step][0]; d.querySelector('#pinS').textContent = T[step][1]; dots.querySelectorAll('i').forEach((x, i) => x.classList.toggle('on', i < code.length)); };
      const bad = () => { dots.classList.remove('bad'); void dots.offsetWidth; dots.classList.add('bad'); try { navigator.vibrate && navigator.vibrate(60); } catch {} };
      const done = () => { d.remove(); removeEventListener('keydown', kb); resolve(); };
      async function full() {
        if (step === 'unlock') { if (await hash(code) === localStorage.getItem(PK)) return done(); code = ''; bad(); paint(); return; }
        if (step === 'create') { first = code; code = ''; step = 'confirm'; paint(); return; }
        if (code === first) { localStorage.setItem(PK, await hash(code)); return done(); }
        code = ''; first = null; step = 'create'; bad(); paint();
      }
      const press = n => { if (n === 'del') code = code.slice(0, -1); else if (code.length < 4) code += n; paint(); if (code.length === 4) setTimeout(full, 120); };
      const kb = e => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
      addEventListener('keydown', kb);
      d.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) press(b.dataset.n); });
      const sk = d.querySelector('#pinSkip'); if (sk) sk.onclick = () => { localStorage.setItem(PK, 'none'); done(); };
      paint();
    });
  }
  async function gate() {
    const p = localStorage.getItem(PK);
    if (!p) await pinScreen('create'); else if (p !== 'none') await pinScreen('unlock');
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      const p2 = localStorage.getItem(PK); if (!p2 || p2 === 'none' || document.getElementById('amsPin')) return;
      if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > LOCK_MS) pinScreen('unlock');
    });
    const lo = document.getElementById('logout');
    if (lo) { lo.hidden = false; lo.textContent = 'Bloquear'; lo.onclick = () => { const p3 = localStorage.getItem(PK); if (p3 && p3 !== 'none') pinScreen('unlock'); else pinScreen('create'); }; }
    window.AMS_MODE_LABEL = 'Guardado en este dispositivo';
  }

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
        dbP = dbP || gate().then(makeLocalDb);
        return dbP;
      }
      dbP = dbP || loadSb().then(currentUser).then(u => u ? makeDb(u) : null);
      return dbP;
    }
  });
})();
