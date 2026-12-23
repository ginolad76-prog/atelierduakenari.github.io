// Video penelepon di tablet: satu file per pesan, di database terpisah supaya daftar pesan tidak ikut memuat ratusan MB video ke memori.
(() => {
  let janji;
  const db = (mode, fn) => (janji ||= new Promise((res, rej) => {
    const r = indexedDB.open('telepon-video', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('file');
    r.onsuccess = () => res(r.result); r.onerror = () => { janji = null; rej(r.error); };
  })).then((d) => new Promise((res, rej) => {
    const tx = d.transaction('file', mode), q = fn(tx.objectStore('file'));
    tx.oncomplete = () => res(q.result); tx.onerror = tx.onabort = () => rej(tx.error);
  }));
  window.TPS_VIDEO = {
    simpan: (id, buf) => db('readwrite', (s) => s.put(buf, id)),
    ambil: (id) => db('readonly', (s) => s.get(id)),
    hapus: (id) => db('readwrite', (s) => s.delete(id)),
    // Isi pesan (suara atau video) dari baris 'messages'.
    isi: async (m) => (m.video ? await window.TPS_VIDEO.ambil(m.id) : m.audio),
  };
})();
