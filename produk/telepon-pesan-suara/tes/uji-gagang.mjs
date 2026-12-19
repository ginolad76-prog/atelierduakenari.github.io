// Uji logika sakelar gagang (tanpa browser): node --test uji-gagang.mjs
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
globalThis.window = globalThis
new Function(readFileSync(new URL('../gagang.js', import.meta.url), 'utf8'))()

// Jam tiruan: setTimeout dan waktu maju bersama.
function alat(opsi) {
  let t = 0, antre = [], n = 0; const log = []
  const g = window.TPS_GAGANG({ tombol: 'F9', ...opsi, angkat: () => log.push('angkat'), tutup: () => log.push('tutup'),
    kini: () => t, nanti: (f, ms) => { antre.push({ f, at: t + ms, id: ++n }); return n }, batal: (id) => { antre = antre.filter((x) => x.id !== id) } })
  const maju = (ms) => { const akhir = t + ms; for (;;) { const x = antre.filter((y) => y.at <= akhir).sort((a, b) => a.at - b.at)[0]; if (!x) break; t = x.at; antre = antre.filter((y) => y !== x); x.f() } t = akhir }
  return { g, log, maju, turun: (repeat = false, code = 'F9') => g.turun({ code, repeat }), naik: (code = 'F9') => g.naik({ code }) }
}

test('ditahan: tekan = angkat, lepas = tutup', () => {
  const a = alat({ mode: 'tahan' }); a.turun(); a.maju(100); assert.deepEqual(a.log, ['angkat']); assert.equal(a.g.terangkat, true)
  a.naik(); a.maju(100); assert.deepEqual(a.log, ['angkat', 'tutup'])
})
test('ditahan: tombol yang berulang sendiri (key repeat) diabaikan', () => {
  const a = alat({ mode: 'tahan' }); a.turun(); for (let i = 0; i < 50; i++) { a.maju(33); a.turun(true) } assert.deepEqual(a.log, ['angkat'])
})
test('ditahan: getaran sakelar tidak memicu angkat/tutup palsu', () => {
  const a = alat({ mode: 'tahan' }); for (let i = 0; i < 5; i++) { a.turun(); a.maju(8); a.naik(); a.maju(8) } a.maju(200); assert.deepEqual(a.log, [])
  a.turun(); a.maju(5); a.naik(); a.maju(5); a.turun(); a.maju(200); assert.deepEqual(a.log, ['angkat'])
})
test('ditahan terbalik: sakelar tertekan saat gagang di tempatnya', () => {
  const a = alat({ mode: 'tahan', terbalik: true }); a.turun(); a.maju(200); assert.deepEqual(a.log, [], 'gagang di tempat saat dinyalakan')
  a.naik(); a.maju(100); a.turun(); a.maju(100); assert.deepEqual(a.log, ['angkat', 'tutup'])
})
test('ditahan: sinyal lepas hilang (halaman kehilangan fokus) tidak membuat telepon macet', () => {
  const a = alat({ mode: 'tahan' }); a.turun(); a.maju(5000); a.turun(); a.maju(200); assert.deepEqual(a.log, ['angkat', 'tutup', 'angkat'])
})
test('satu ketukan: bergantian angkat lalu tutup, getaran dalam 300 ms dihitung sekali', () => {
  const a = alat({ mode: 'ketuk' }); a.turun(); a.naik(); a.maju(20); a.turun(); a.naik(); a.maju(1000); assert.deepEqual(a.log, ['angkat'])
  a.turun(); a.turun(true); a.naik(); a.maju(1000); assert.deepEqual(a.log, ['angkat', 'tutup'])
})
test('satu ketukan: kru bisa menyamakan posisi bila tertukar', () => {
  const a = alat({ mode: 'ketuk' }); a.turun(); a.maju(500); a.g.setel(false); assert.equal(a.g.terangkat, false); a.turun(); a.maju(500); assert.deepEqual(a.log, ['angkat', 'angkat'])
})
test('tombol lain dan mode mati diabaikan', () => {
  const a = alat({ mode: 'tahan' }); assert.equal(a.turun(false, 'KeyA'), false); a.maju(200); assert.deepEqual(a.log, [])
  const b = alat({ mode: 'mati' }); assert.equal(b.turun(), false); b.maju(200); assert.deepEqual(b.log, [])
})
