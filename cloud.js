// Connects the book to Supabase: sign-in, saved items, live updates and files.
if (window.BOOK?.url && window.BOOK?.key && window.supabase) {
  const sb = supabase.createClient(BOOK.url, BOOK.key), store = {}, subs = {}, urls = new Map();
  const fail = (code, message = code) => Object.assign(new Error(message), { code });
  const check = r => { if (r.error) throw fail(!r.error.code || r.error.code === 'PGRST000' ? 'unavailable' : 'invalid_argument', r.error.message); return r.data };
  const snap = c => ({ metadata: { fromCache: false }, docs: Object.entries(store[c] || {}).map(([id, d]) => ({ id, exists: true, data: () => d })) });
  const tell = c => (subs[c] || []).forEach(f => f(snap(c)));
  const put = (c, id, d) => { store[c] = { ...store[c] }; if (d) store[c][id] = d; else delete store[c][id]; tell(c) };
  const merge = (a, p) => ({ ...a, ...p, ...(p.loves ? { loves: { ...a?.loves, ...p.loves } } : {}) });

  let writes = 0, loading = null;
  const load = () => loading ||= (async () => {
    try {
      const all = []; const before = writes;
      for (let from = 0; ; from += 1000) { const p = check(await sb.from('docs').select('col,id,data').order('col').order('id').range(from, from + 999)); all.push(...p); if (p.length < 1000) break }
      if (writes !== before) return void setTimeout(load, 1500); // something was saved meanwhile: read again
      for (const c in store) store[c] = {};
      for (const r of all) (store[r.col] ||= {})[r.id] = r.data;
      load.done = true; for (const c in subs) tell(c);
    } catch { setTimeout(load, 5000) } finally { loading = null }
  })();

  const doc = path => {
    const [c, id] = path.split('/');
    const run = async (next, call) => { writes++; put(c, id, next); try { const r = check(await call()); if (r === false) throw fail('invalid_argument'); } catch (e) { setTimeout(load, 300); throw e } };
    return {
      set: d => run(d, () => sb.from('docs').upsert({ col: c, id, data: d, updated_at: new Date().toISOString() })),
      update: p => run(merge(store[c]?.[id], p), () => sb.rpc('merge_doc', { c, i: id, patch: p })),
      delete: () => run(null, () => sb.from('docs').delete().eq('col', c).eq('id', id))
    };
  };
  const ns = {
    db: { doc, collection: c => ({ onSnapshot(f) { (subs[c] ||= []).push(f); store[c] ||= {}; if (load.done) f(snap(c)) } }) },
    assets: {
      async upload(b) {
        if (b.size > 50 * 1048576) throw fail('too_large');
        const id = crypto.randomUUID(), r = await sb.storage.from('book').upload(id, b, { contentType: b.type || 'application/octet-stream', cacheControl: '31536000' });
        if (r.error) throw fail(/exceeded|too large/i.test(r.error.message) ? 'too_large' : 'upstream_error', r.error.message);
        return { id };
      },
      delete: async id => check(await sb.storage.from('book').remove([id]))
    }
  };

  // sign-in
  const D = document.createElement('dialog'); D.id = 'login';
  D.innerHTML = '<form><h2>Who’s there?</h2><p>This book belongs to two people. Sign in to open it.</p><label>Email<input id="l-email" type="email" autocomplete="username" required></label><label>Password<input id="l-pass" type="password" autocomplete="current-password" required></label><p role="alert"></p><button class="btn pink">Open our book</button></form>';
  document.body.append(D); D.addEventListener('cancel', e => e.preventDefault());
  const signedIn = (async () => {
    const { data: { session } } = await sb.auth.getSession(); if (session) return session.user;
    D.showModal();
    return new Promise(done => D.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault(); const b = D.querySelector('button'), msg = D.querySelector('[role=alert]'); b.disabled = true; msg.textContent = '';
      const { data, error } = await sb.auth.signInWithPassword({ email: D.querySelector('#l-email').value.trim(), password: D.querySelector('#l-pass').value });
      b.disabled = false;
      if (error) { msg.textContent = error.status === 400 ? 'That email and password don’t match.' : 'Couldn’t sign in. Check your connection and try again.'; return }
      D.querySelector('form').reset(); D.close(); done(data.user);
    }));
  })();
  const ready = signedIn.then(async user => {
    ns.user = { id: async () => user.id };
    // "joined" is not enough: changes only flow once the server confirms with a system message
    let live = false, last = 0, chan = null;
    const refresh = () => { last = Date.now(); load() };
    const join = async () => {
      live = false; if (chan) await sb.removeChannel(chan).catch(() => {});
      await sb.realtime.setAuth();
      chan = sb.channel('book').on('system', {}, m => { if (m.extension === 'postgres_changes') { live = m.status === 'ok'; if (live) refresh() } })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, m => {
          const gone = m.eventType === 'DELETE', r = gone ? m.old : m.new; if (r?.col) { writes++; put(r.col, r.id, gone ? null : r.data) }
        }).subscribe(s => { if (s !== 'SUBSCRIBED') live = false });
    };
    join(); refresh(); let waits = 0;
    // safety net: check often until live updates are confirmed, and now and then after that
    setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - last > (live ? 30000 : 4000)) refresh();
      waits = live ? 0 : waits + 1; if (waits === 6) { waits = 0; join() }
    }, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() });
  });

  window.claude = {
    cloud: true, use: async n => { await ready; return ns[n] || null },
    // files are private, so each one gets a temporary link
    blob(id) {
      const u = urls.get(id); if (u && u.until > Date.now()) return u.p;
      const p = sb.storage.from('book').createSignedUrl(id, 86400).then(r => { if (r.error) { urls.delete(id); throw r.error } return r.data.signedUrl });
      urls.set(id, { p, until: Date.now() + 8e7 }); return p;
    },
    async password(v) { const { error } = await sb.auth.updateUser({ password: v }); return error ? error.message : '' },
    async leave() { await sb.auth.signOut({ scope: 'local' }); location.reload() }
  };
}
