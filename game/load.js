// Fetches the game's large files. They are stored gzipped and written as base64 text, in parts.
// Unpacking happens on a second thread, so the picture never stops for it, and everything fetched once is kept
// in this browser (IndexedDB), so the next visit does not download it again. FILES lists every file: how many
// parts, the gzipped size in bytes, and a fingerprint, so a changed file is always fetched afresh.
window.WelkinLoad = FILES => {
  // ---- the second thread
  const work = () => {
    const T = new Uint8Array(256); 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => { T[c.charCodeAt(0)] = i; });
    const two = new Uint16Array(65536); for (let a = 0; a < 128; a++) for (let b = 0; b < 128; b++) two[a | b << 8] = T[a] << 6 | T[b];
    const jobs = new Map();
    function decode(u) {   // u holds whole groups of four letters
      let n = u.length / 4 * 3; if (u[u.length - 1] === 61) n--; if (u[u.length - 2] === 61) n--;
      const out = new Uint8Array(u.length / 4 * 3), W = u.byteOffset % 2 ? new Uint16Array(u.slice().buffer) : new Uint16Array(u.buffer, u.byteOffset, u.length >> 1);
      for (let i = 0, o = 0; i < W.length; i += 2, o += 3) { const v = two[W[i]] << 12 | two[W[i + 1]]; out[o] = v >> 16; out[o + 1] = v >> 8; out[o + 2] = v; }
      return out.subarray(0, n);
    }
    function open(id, keep) {
      const d = new DecompressionStream('gzip'), j = { w:d.writable.getWriter(), rest:null, raw:keep ? [] : null };
      jobs.set(id, j); j.done = (async () => { const r = d.readable.getReader(); for (;;) { const { done, value } = await r.read(); if (done) return; postMessage({ id, out:value }, [value.buffer]); } })();
      j.done.catch(() => {}); return j;
    }
    onmessage = async ({ data:m }) => {
      if (m.hi) return postMessage({ id:0 });
      try {
        let j = jobs.get(m.id) || open(m.id, m.text);
        if (m.text) {
          let u = m.text; if (j.rest) { const v = new Uint8Array(j.rest.length + u.length); v.set(j.rest); v.set(u, j.rest.length); u = v; j.rest = null; }
          const n = u.length - u.length % 4; if (n < u.length) j.rest = u.slice(n); if (!n) return;
          const b = decode(u.subarray(0, n)); j.raw.push(b); j.w.write(b).catch(() => {}); postMessage({ id:m.id, got:b.length });
        } else if (m.gz) j.w.write(m.gz).catch(() => {});
        else if (m.end) { jobs.delete(m.id); j.w.close().catch(() => {}); await j.done; postMessage({ id:m.id, end:1, raw:j.raw && new Blob(j.raw) }); }
      } catch (e) { jobs.delete(m.id); postMessage({ id:m.id, bad:String(e && e.message || e) }); }
    };
  };
  const src = '(' + work + ')()', subs = new Map(); let hand = null, ids = 0, upped = false;
  const hear = m => { const f = subs.get(m.id); if (f) f(m); };
  try { hand = new Worker(URL.createObjectURL(new Blob([src], { type:'text/javascript' }))); hand.onmessage = e => hear(e.data); hand.onerror = () => { hand = null; here(); if (upped) for (const f of [...subs.values()]) f({ bad:'thread' }); }; } catch (e) { hand = null; }
  let onmsg = null;   // where a page may not start a second thread, the same code runs on this one
  const here = () => { if (!onmsg) { const box = {}; new Function('box', 'postMessage', 'let onmessage; (' + String(work).replace('onmessage = async', 'box.f = async') + ')();')(box, m => queueMicrotask(() => hear(m))); onmsg = m => box.f({ data:m }); } };
  if (!hand) here();
  const up = !hand ? Promise.resolve() : new Promise(res => { const t = setTimeout(() => { hand = null; here(); res(); }, 4000); subs.set(0, () => { clearTimeout(t); res(); }); const bad = hand.onerror; hand.onerror = () => { bad(); clearTimeout(t); res(); }; hand.postMessage({ id:0, hi:1 }); });
  const send = (m, t) => { if (hand) hand.postMessage(m, t || []); else onmsg(m); };

  // ---- what is kept in this browser
  let shut = false;
  const db = new Promise(res => { try { const q = indexedDB.open('welkin3d_files', 1); setTimeout(() => res(null), 3000); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => res(q.result); q.onerror = q.onblocked = () => res(null); } catch (e) { res(null); } });
  const ask = async (mode, f) => { const d = await db; if (!d || shut) return undefined; return new Promise(res => { try { const t = d.transaction('f', mode), q = f(t.objectStore('f')); if (mode === 'readonly') { q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } else { t.oncomplete = () => res(true); t.onabort = t.onerror = () => { shut = true; res(false); }; } } catch (e) { res(undefined); } }); };   // no room left: go on without keeping
  const key = n => n + '|' + (FILES[n] ? FILES[n][2] : ''), had = new Set();
  const known = ask('readonly', s => s.getAllKeys()).then(L => { const fit = new Set(Object.keys(FILES).map(key)), old = []; for (const k of L || []) if (fit.has(k)) had.add(k); else old.push(k); if (old.length) ask('readwrite', s => { for (const k of old) s.delete(k); return s; }); return had; });

  // ---- one file, as a stream of unpacked bytes
  async function text(url, v, low) {
    const o = low ? { priority:'low' } : {};
    for (let i = 0; ; i++) { try { let r = await fetch0(url + (v ? '?v=' + v : ''), o); if (!r.ok && v) r = await fetch0(url, o); if (r.ok) return r; throw new Error('A game file did not download (' + r.status + ').'); } catch (e) { if (i >= 2) throw e; await new Promise(q => setTimeout(q, 500 * (i + 1))); } }
  }
  const fetch0 = window.fetch.bind(window);
  function stream(name, { tell = null, low = false, bad = null } = {}) {
    const [parts, , hash] = FILES[name] || [1, 0, ''], id = ++ids; let stop = false;
    return new ReadableStream({ async start(out) {
      const fail = e => { if (stop) return; stop = true; subs.delete(id); if (bad) bad(e); try { out.error(e); } catch (x) {} };
      subs.set(id, m => {
        if (m.out) { if (!stop) out.enqueue(m.out); } else if (m.got) { if (tell) tell(m.got); } else if (m.bad) fail(new Error(m.bad));
        else if (m.end) { subs.delete(id); if (stop) return; stop = true; out.close(); if (m.raw && hash) ask('readwrite', s => s.put(m.raw, key(name))).then(ok => { if (ok) had.add(key(name)); }); }
      });
      try {
        await up; upped = true; await known; let b = had.has(key(name)) ? await ask('readonly', s => s.get(key(name))) : null; if (b && b.arrayBuffer) b = await b.arrayBuffer().catch(() => null);
        if (b && b.byteLength) { const u = new Uint8Array(b), step = 1 << 20; for (let i = 0; i < u.length; i += step) { const c = u.slice(i, i + step); send({ id, gz:c }, [c.buffer]); if (tell) tell(c.length); } send({ id, end:1 }); return; }
        const L = []; for (let p = 0; p < parts; p++) { const q = text('game/' + name + '-' + p + '.txt', hash, low); q.catch(() => {}); L.push(q); }
        for (const q of L) { const r = (await q).body.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; if (stop) return; send({ id, text:value }, [value.buffer]); } }
        send({ id, end:1 });
      } catch (e) { fail(e); }
    } });
  }
  const bytes = (name, o) => new Response(stream(name, o)).arrayBuffer().then(b => new Uint8Array(b));

  // ---- places, bodies and music wanted soon, one at a time and out of the way of anything wanted now
  const ready = new Map(), line = []; let held = 0, busy = 0, now = 0;
  function pump() {
    if (busy || now || !line.length) return; const n = line.shift(); if (ready.has(n)) return pump(); busy = 1;
    const slot = { p:null, size:0 }; ready.set(n, slot); slot.p = bytes(n, { low:true });
    slot.p.then(b => { slot.size = b.length; held += b.length; for (const [k, s] of ready) { if (held < 40e6 || k === n) break; if (s.size) { held -= s.size; ready.delete(k); } } }, () => ready.delete(n)).finally(() => { busy = 0; pump(); });
  }
  const saver = () => { const c = navigator.connection; return !!(c && c.saveData); };
  return {
    stream, bytes,
    /** Wanted now. Uses what was fetched ahead, if it is there or on its way. */
    take(n) { const s = ready.get(n); if (s) { ready.delete(n); held -= s.size; return s.p.catch(() => bytes(n)); } const i = line.indexOf(n); if (i >= 0) line.splice(i, 1); now++; return bytes(n).finally(() => { now--; pump(); }); },
    /** Wanted soon. first: before the others that wait. */
    ahead(L, first) { if (saver()) return; L = L.filter(n => FILES[n] && !ready.has(n) && !line.includes(n)); if (first) line.unshift(...L); else line.push(...L); if (line.length > 60) line.length = 60; pump(); },
    /** Whether all of these are already kept here. */
    kept:async L => { await known; return L.every(n => had.has(key(n))); }
  };
};
