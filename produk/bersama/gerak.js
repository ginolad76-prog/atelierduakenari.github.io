/* Gerak Dua Kenari · umpan balik ketukan & animasi bersama (pasangan gerak.css). Tanpa library.
   Pasang sebelum skrip aplikasi. Semua fungsi aman dipanggil dengan elemen null; animasi tidak menghalangi klik.
   Otomatis: setiap ketukan tombol/tautan/pilihan = riak emas di titik sentuh + getar 10 ms.
   DKGerak.sibuk(btn, fn)   kuncup melati (kuncup.css) + disabled selama fn (janji) berjalan; ketuk dobel diabaikan
   DKGerak.getar(jenis)     "ketuk" | "sukses" | "galat" | angka
   DKGerak.goyang(el)       isian/form salah: goyang + garis merah + getar galat
   DKGerak.layar(el)        animasi masuk saat ganti layar
   DKGerak.pop(el)          denyut kecil pada pilihan yang baru dipilih
   DKGerak.detak(wadah, n)  angka hitung mundur + cincin emas (sedetik)
   DKGerak.segel(inisial, teks)  segel lilin sukses + serpih emas
   DKGerak.kabar(teks, jenis)    pesan singkat di bawah layar ("sukses" | "galat" | "info") */
(function () {
  "use strict";
  if (window.DKGerak) return;
  var doc = document, mq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  var kurangi = function () { return !!(mq && mq.matches); };
  function ulang(el, k, ms) {
    if (!el || !el.classList) return;
    el.classList.remove(k); void el.offsetWidth; el.classList.add(k);
    clearTimeout(el["_dg" + k]); el["_dg" + k] = setTimeout(function () { el.classList.remove(k); }, ms || 600);
  }
  var POLA = { ketuk: 10, sukses: [18, 60, 28], galat: [45, 40, 45] };
  function getar(j) {
    try {
      if (!navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
      navigator.vibrate(POLA[j] != null ? POLA[j] : (j || 10));
    } catch (e) {}
  }
  function sibuk(btn, fn) {
    var jalan = function () { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } };
    if (!btn) return jalan();
    if (btn._dgJanji) return btn._dgJanji;
    var tadi = !!btn.disabled;
    var k = doc.createElement("span"); k.className = "dk-kuncup"; k.setAttribute("aria-hidden", "true"); k.innerHTML = "<i></i><i></i><i></i><i></i><i></i>";
    btn.classList.add("dg-sibuk"); btn.setAttribute("aria-busy", "true"); btn.disabled = true; btn.appendChild(k);
    var beres = function () { btn._dgJanji = null; btn.classList.remove("dg-sibuk"); btn.removeAttribute("aria-busy"); btn.disabled = tadi; k.remove(); };
    btn._dgJanji = jalan().then(function (v) { beres(); return v; }, function (e) { beres(); throw e; });
    return btn._dgJanji;
  }
  function goyang(el) { ulang(el, "dg-goyang", 700); getar("galat"); }
  function layar(el) { ulang(el, "dg-layar", 400); }
  function pop(el) { ulang(el, "dg-pop", 400); }
  function detak(wadah, teks) {
    if (!wadah) return;
    wadah.innerHTML = "";
    if (teks === "" || teks == null) return;
    var c = doc.createElement("i"); c.className = "dg-cincin"; c.setAttribute("aria-hidden", "true");
    var s = doc.createElement("span"); s.className = "dg-detak"; s.textContent = teks;
    wadah.appendChild(c); wadah.appendChild(s); getar("ketuk");
  }
  function serpih(x, y) {
    if (kurangi() || !doc.body) return;
    var w = doc.createElement("div"); w.className = "dg-serpih"; w.style.left = x + "px"; w.style.top = y + "px";
    for (var i = 0; i < 18; i++) {
      var p = doc.createElement("i"), a = (Math.PI * 2 * i) / 18 + Math.random() * 0.4, r = 90 + Math.random() * 90;
      p.style.setProperty("--x", Math.cos(a) * r + "px"); p.style.setProperty("--y", Math.sin(a) * r + 40 + "px");
      p.style.setProperty("--r", (Math.random() * 540 - 270) + "deg"); p.style.setProperty("--d", (Math.random() * 0.12) + "s");
      p.style.setProperty("--t", (0.7 + Math.random() * 0.5) + "s"); w.appendChild(p);
    }
    doc.body.appendChild(w); setTimeout(function () { w.remove(); }, 1500);
  }
  function segel(inisial, teks) {
    if (!doc.body) return;
    var w = doc.createElement("div"); w.className = "dg-segel"; w.setAttribute("aria-hidden", "true");
    var b = doc.createElement("b"); b.textContent = inisial || "dk";
    if (teks) { var s = doc.createElement("small"); s.textContent = teks; b.appendChild(s); }
    w.appendChild(b); doc.body.appendChild(w);
    serpih(innerWidth / 2, innerHeight / 2); getar("sukses");
    setTimeout(function () { w.remove(); }, 1600);
  }
  var kotak = null, jam = 0;
  function kabar(teks, jenis) {
    if (!doc.body) return;
    if (kotak) kotak.remove();
    kotak = doc.createElement("div"); kotak.className = "dg-kabar"; kotak.setAttribute("role", jenis === "galat" ? "alert" : "status");
    kotak.dataset.jenis = jenis || "info"; kotak.textContent = teks; doc.body.appendChild(kotak);
    if (jenis === "galat") getar("galat");
    var k = kotak; clearTimeout(jam); jam = setTimeout(function () { k.remove(); if (kotak === k) kotak = null; }, 3200);
  }
  // Ketukan: riak emas + getar 10 ms untuk semua yang bisa diketuk (tombol nonaktif tidak bereaksi).
  // Halaman yang sudah memakai sentuh.js (riak di dalam tombol) memasang <html data-riak="sentuh">: riak emas ini tidak ikut.
  doc.addEventListener("pointerdown", function (e) {
    if (doc.documentElement.getAttribute("data-riak") === "sentuh") return;
    var t = e.target && e.target.closest && e.target.closest("button,a[href],[role=button],[role=radio],summary,label.video-sakelar,.cermin");
    if (!t || t.disabled || t.getAttribute("aria-disabled") === "true") return;
    if (t.matches("a[href]")) return; // tautan: riak saat klik, tanpa getar (Safari iPhone batal pindah halaman bila isi bertambah saat disentuh)
    getar("ketuk");
    riakEmas(e.clientX, e.clientY);
  }, { passive: true });
  doc.addEventListener("click", function (e) {
    if (doc.documentElement.getAttribute("data-riak") === "sentuh") return;
    var t = e.target && e.target.closest && e.target.closest("a[href]");
    if (!t || t.getAttribute("aria-disabled") === "true" || !e.detail) return;
    riakEmas(e.clientX, e.clientY);
  });
  function riakEmas(x, y) {
    if (kurangi()) return;
    var r = doc.createElement("i"); r.className = "dg-riak"; r.style.left = x + "px"; r.style.top = y + "px";
    doc.body.appendChild(r); setTimeout(function () { r.remove(); }, 500);
  }
  window.DKGerak = { sibuk: sibuk, getar: getar, goyang: goyang, layar: layar, pop: pop, detak: detak, segel: segel, kabar: kabar };
})();
