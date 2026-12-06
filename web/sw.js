// Service worker SIDUK Desa: hanya menyimpan "cangkang" aplikasi (HTML, skrip, ikon).
// Data warga TIDAK pernah disimpan di cache; data selalu diambil langsung dari Firebase.
// Naikkan angka VERSI setiap kali index.html atau backend.js diganti, agar HP ikut memperbarui.
const VERSI = 'siduk-v6-3';
const CANGKANG = ['./', './index.html', './backend.js', './firebase-config.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(CANGKANG)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSI).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // Biarkan permintaan ke Firebase (Google) dan semua POST langsung ke jaringan.
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  // Network-first: selalu coba versi terbaru, cadangan dari cache bila offline.
  e.respondWith(
    fetch(r).then(res => {
      if (res && res.ok) { const salin = res.clone(); caches.open(VERSI).then(c => c.put(r, salin)); }
      return res;
    }).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
