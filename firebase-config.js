// Isi dengan konfigurasi aplikasi web dari Firebase Console:
// Project settings (ikon roda gigi) > Your apps > Web app > SDK setup and configuration > Config.
// Konfigurasi ini memang boleh terlihat di browser. Yang melindungi data adalah
// Firebase Authentication dan Firestore Security Rules (firestore.rules), bukan kerahasiaan kunci ini.
window.SIDUK_FIREBASE_CONFIG = {
  apiKey: 'GANTI-DENGAN-API-KEY',
  authDomain: 'NAMA-PROYEK.firebaseapp.com',
  projectId: 'NAMA-PROYEK',
  storageBucket: 'NAMA-PROYEK.firebasestorage.app',
  messagingSenderId: 'GANTI',
  appId: 'GANTI'
};
