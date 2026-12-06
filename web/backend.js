/* SIDUK Desa - lapisan data Firebase (Authentication + Firestore).
   Menggantikan Code.gs (Google Apps Script). Berjalan di browser; keamanan dijaga
   oleh Firestore Security Rules (firestore.rules). Tanpa Cloud Functions, jadi tetap
   bisa dipakai di paket gratis Firebase (Spark). */
const FBX = {ok:false, cfg:null, auth:null, db:null, me:null};
const FBX_DOMAIN = 'siduk.app';
const FBX_BLN = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const FBX_MUTASI = {addPend:1,delPend:1,setSk:1,addMutasi:1,addAduan:1,reply:1,addDusun:1,renDusun:1,delDusun:1,addPetugas:1,resetPin:1,setLogo:1,delPetugas:1,addBantuan:1,delBantuan:1,addPeristiwa:1,addLampiran:1,delLampiran:1,updPengaduan:1,delPengaduan:1,updPeristiwa:1,delPeristiwa:1,updMutasi:1,delMutasi:1,updPend:1,delPend:1};
const FBX_LAMP_TIPE = ['image/jpeg','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const FBX_LAMP_MAKS = 880000; // karakter base64, di bawah batas 1 MiB per dokumen Firestore
const FBX_BANTUAN_STD = ['PKH','BPNT','PBI-JKN','BLT Desa','PIP']; // isi awal, hanya sekali saat admin pertama kali membuka aplikasi

(function fbxInit(){
  const cfg = window.SIDUK_FIREBASE_CONFIG;
  if(!cfg || !cfg.apiKey || /^GANTI/.test(cfg.apiKey) || typeof firebase === 'undefined') return;
  FBX.cfg = cfg;
  if(!firebase.apps.length) firebase.initializeApp(cfg);
  FBX.auth = firebase.auth();
  FBX.db = firebase.firestore();
  FBX.ok = true;
})();

/* ---------- util ---------- */
const fbPad = n => String(n).padStart(2, '0');
const fbEmail = akun => String(akun || '').trim().toLowerCase() + '@' + FBX_DOMAIN;
const fbStamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' '); // WIB
const fbClean = o => JSON.parse(JSON.stringify(o)); // buang undefined (Firestore menolaknya)
const fbDocs = snap => snap.docs.map(d => ({...d.data(), id: d.id}));
const fbNewId = () => 'I' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fbRekapId = k => encodeURIComponent(k.dusun + '|' + k.rw + '|' + k.rt);
const fbDenied = () => new Error('Tidak diizinkan');
function fbErr(e){
  const c = (e && e.code) || '';
  if(c === 'permission-denied') return 'Tidak diizinkan: di luar wilayah Anda atau sesi sudah habis';
  if(c === 'unavailable' || /network/i.test(c)) return 'Tidak ada koneksi internet';
  return (e && e.message) || String(e);
}
function fbOwn(r){
  const m = FBX.me;
  if(m.adm) return true;
  return r.dusun === m.dusun && String(r.rw) === String(m.rw) && (m.jab === 'RW' || String(r.rt) === String(m.rt));
}
function fbValidAkun(a){ return /^[a-z0-9._-]+$/.test(a); }

/* ---------- masuk / keluar ---------- */
async function fbLogin(a){
  if(!FBX.ok) throw new Error('Firebase belum disiapkan (cek firebase-config.js)');
  const adm = a.role === 'admin';
  const akun = String(a.akun || '').trim().toLowerCase();
  if(!adm && !fbValidAkun(akun)) throw new Error('Nama akun hanya huruf, angka, titik, strip, atau garis bawah');
  let uid;
  try{
    const c = await FBX.auth.signInWithEmailAndPassword(adm ? 'admin@' + FBX_DOMAIN : fbEmail(akun), String(a.pin || ''));
    uid = c.user.uid;
  }catch(e){
    throw new Error('Akun/PIN salah, atau akun belum didaftarkan admin');
  }
  const tolak = async msg => { await FBX.auth.signOut(); throw new Error(msg); };
  if(adm){
    const s = await FBX.db.collection('admins').doc(uid).get();
    if(!s.exists) return tolak('Akun ini bukan admin desa');
    FBX.me = {adm:true, nama:'Admin Desa', uid};
  }else{
    const s = await FBX.db.collection('petugas').doc(uid).get();
    if(!s.exists) return tolak('Akun/PIN salah, atau akun belum didaftarkan admin');
    const p = s.data();
    FBX.me = {...p, adm:false, uid, jab:String(p.jabatan || 'RT').toUpperCase()};
  }
}
function fbLogout(){
  FBX.me = null;
  if(FBX.ok) FBX.auth.signOut().catch(() => {});
}

/* ---------- pintu utama: dipanggil oleh index.html ---------- */
async function api(action, d = {}){
  if(!FBX.ok) throw new Error('Firebase belum disiapkan (cek firebase-config.js)');
  if(!FBX.me) throw new Error('Sesi habis, silakan masuk ulang');
  try{
    if(action === 'pull') return {ok:true, ...(await fbPull())};
    const fn = FBX_AKSI[action];
    if(!fn) throw new Error('Aksi tidak dikenal');
    const r = (await fn(d)) || {};
    if(FBX_MUTASI[action]) await fbCatat(action, d);
    return {ok:true, ...r};
  }catch(e){
    throw new Error(fbErr(e));
  }
}

function fbCatat(aksi, q){
  const row = q.row || {};
  const detail = [q.id, q.akun, q.sk, row.nama, row.nik, row.judul, row.dusun, row.akun, row.nama && row.jabatan ? row.jabatan : '']
    .filter(x => x !== undefined && x !== null && x !== '').join(' | ');
  return FBX.db.collection('audit').add({waktu: fbStamp(), akun: FBX.me.akun || FBX.me.nama || '', aksi, detail}).catch(() => {});
}

/* ---------- baca data (sesuai wilayah) ---------- */
async function fbSeedBantuan(){
  const db = FBX.db, flag = db.collection('settings').doc('bantuan_seeded');
  const s = await flag.get();
  if(s.exists) return;
  const b = db.batch();
  FBX_BANTUAN_STD.forEach((nama, i) => b.set(db.collection('bantuan').doc('b' + i), {id:'b' + i, nama}));
  b.set(flag, {value: true});
  await b.commit();
}

async function fbPull(){
  const db = FBX.db;
  // muat ulang profil petugas agar "terakhir input" selalu segar
  if(!FBX.me.adm){
    const s = await db.collection('petugas').doc(FBX.me.uid).get();
    if(!s.exists) throw new Error('Akun/PIN salah, atau akun belum didaftarkan admin');
    FBX.me = {...s.data(), adm:false, uid:FBX.me.uid, jab:String(s.data().jabatan || 'RT').toUpperCase()};
  }
  const cur = FBX.me;
  if(cur.adm) await fbSeedBantuan();
  // Query harus sesuai dengan aturan wilayah di firestore.rules
  const wil = q => {
    if(cur.adm) return q;
    q = q.where('dusun', '==', cur.dusun).where('rw', '==', String(cur.rw));
    return cur.jab === 'RW' ? q : q.where('rt', '==', String(cur.rt));
  };
  const [pend, aduan, mutasi, dusun, bantuan, peristiwa, petugas, logo] = await Promise.all([
    wil(db.collection('penduduk')).get(),
    wil(db.collection('pengaduan')).get(),
    wil(db.collection('mutasi')).get(),
    db.collection('dusun').get(),
    db.collection('bantuan').get(),
    wil(db.collection('peristiwa')).get(),
    cur.adm ? db.collection('petugas').get() : Promise.resolve(null),
    cur.adm ? db.collection('settings').doc('logo_admin').get() : Promise.resolve(null)
  ]);
  return {
    me: cur.adm ? 'Admin Desa' : cur.nama,
    terakhir: cur.adm ? '' : (cur.terakhir || ''),
    logo: cur.adm ? ((logo && logo.exists && logo.data().value) || '') : (cur.logo || ''),
    sc: cur.adm ? {} : {dusun:cur.dusun, rw:cur.rw, rt:cur.rt, jab:cur.jab},
    pend: fbDocs(pend), aduan: fbDocs(aduan), mutasi: fbDocs(mutasi), dusun: fbDocs(dusun), bantuan: fbDocs(bantuan), peristiwa: fbDocs(peristiwa),
    petugas: petugas ? fbDocs(petugas).map(p => ({...p, pin: undefined, logo: p.logo ? '1' : '', terakhir: p.terakhir || ''})) : []
  };
}

async function fbPetugasRef(akun){
  const a = String(akun || '').trim().toLowerCase();
  if(!FBX.me.adm){
    return a === String(FBX.me.akun || '').toLowerCase() ? FBX.db.collection('petugas').doc(FBX.me.uid) : null;
  }
  const s = await FBX.db.collection('petugas').where('akun', '==', a).limit(1).get();
  return s.empty ? null : s.docs[0].ref;
}

async function fbTouch(){
  if(FBX.me.adm) return;
  const t = fbStamp();
  await FBX.db.collection('petugas').doc(FBX.me.uid).update({terakhir: t}).catch(() => {});
  FBX.me.terakhir = t;
}

// Tambah warga dengan NIK unik. Indeks niks/{nik} menjamin NIK tidak dobel.
async function fbTambahWarga(row){
  const db = FBX.db, idx = db.collection('niks').doc(String(row.nik));
  await db.runTransaction(async tx => {
    const s = await tx.get(idx);
    if(s.exists) throw new Error('NIK sudah terdaftar');
    tx.set(idx, {pid: String(row.id), dusun: String(row.dusun), rw: String(row.rw), rt: String(row.rt)});
    tx.set(db.collection('penduduk').doc(String(row.id)), row);
  });
}

async function fbHapusWarga(id){
  const db = FBX.db, ref = db.collection('penduduk').doc(String(id));
  const s = await ref.get();
  if(!s.exists || !fbOwn(s.data())) throw new Error('Data warga tidak ditemukan');
  const p = s.data(), ni = db.collection('niks').doc(String(p.nik));
  const ns = await ni.get();
  const b = db.batch();
  b.delete(ref);
  if(ns.exists && ns.data().pid === String(id)) b.delete(ni);
  await b.commit();
  return p;
}

// Kembalikan warga dari snapshot (dipakai saat catatan kematian/pindah dihapus)
async function fbPulihWarga(snap){
  if(!snap || !snap.id || !snap.nik) return;
  const db = FBX.db, idx = db.collection('niks').doc(String(snap.nik));
  if((await idx.get()).exists) return; // NIK sudah terdaftar lagi, jangan ditimpa
  const ref = db.collection('penduduk').doc(String(snap.id));
  if((await ref.get()).exists) return;
  const b = db.batch();
  b.set(ref, snap);
  b.set(idx, {pid: String(snap.id), dusun: String(snap.dusun), rw: String(snap.rw), rt: String(snap.rt)});
  await b.commit();
}

async function fbBatchUpdate(docs, data){
  for(let i = 0; i < docs.length; i += 400){
    const b = FBX.db.batch();
    docs.slice(i, i + 400).forEach(x => b.update(x.ref, data));
    await b.commit();
  }
}
async function fbBatchDelete(refs){
  for(let i = 0; i < refs.length; i += 400){
    const b = FBX.db.batch();
    refs.slice(i, i + 400).forEach(r => b.delete(r));
    await b.commit();
  }
}

/* ---------- rekap publik (per RT, lalu dijumlahkan) ---------- */
// Setiap RT punya satu dokumen rekap/{dusun|rw|rt}. Dihitung ulang oleh petugas
// setiap kali data wilayahnya berubah, sehingga halaman publik selalu mutakhir.
async function fbRekapRT(k){
  const db = FBX.db;
  const w = q => q.where('dusun', '==', k.dusun).where('rw', '==', String(k.rw)).where('rt', '==', String(k.rt));
  const [ps, ms] = await Promise.all([w(db.collection('penduduk')).get(), w(db.collection('mutasi')).get()]);
  const L = ps.docs.map(d => d.data()), M = ms.docs.map(d => d.data());
  const nw = new Date(Date.now() + 7 * 3600e3), y = nw.getUTCFullYear(), mo = nw.getUTCMonth();
  const cm = y + '-' + fbPad(mo + 1);
  const c = f => L.filter(f).length;
  const labels = [], tD = [], tP = [];
  for(let i = 5; i >= 0; i--){
    const d = new Date(Date.UTC(y, mo - i, 1));
    const key = d.getUTCFullYear() + '-' + fbPad(d.getUTCMonth() + 1);
    labels.push(FBX_BLN[d.getUTCMonth()]);
    tD.push(M.filter(m => m.jenis === 'Datang' && String(m.tgl).indexOf(key) === 0).length);
    tP.push(M.filter(m => m.jenis === 'Pindah' && String(m.tgl).indexOf(key) === 0).length);
  }
  await db.collection('rekap').doc(fbRekapId(k)).set({
    dusun: String(k.dusun), rw: String(k.rw), rt: String(k.rt),
    jiwa: L.length, kk: new Set(L.map(p => p.nkk)).size,
    l: c(p => p.jk === 'L'), p: c(p => p.jk === 'P'),
    belum: c(p => p.sk === 'Belum Menikah'), kawin: c(p => p.sk === 'Menikah'),
    ch: c(p => p.sk === 'Cerai Hidup'), cm: c(p => p.sk === 'Cerai Mati'),
    bansos: c(p => (p.bn || []).some(x => x && x !== 'Tidak ada')),
    datang: M.filter(m => m.jenis === 'Datang').length,
    pindah: M.filter(m => m.jenis === 'Pindah').length,
    dB: M.filter(m => m.jenis === 'Datang' && String(m.tgl).indexOf(cm) === 0).length,
    pB: M.filter(m => m.jenis === 'Pindah' && String(m.tgl).indexOf(cm) === 0).length,
    labels, tDatang: tD, tPindah: tP, updated: fbStamp()
  });
}
async function fbRekapAt(list){
  const seen = {}, ks = [];
  list.forEach(k => {
    if(!k || !k.rt) return;
    const id = fbRekapId(k);
    if(seen[id]) return;
    seen[id] = 1;
    ks.push({dusun:String(k.dusun), rw:String(k.rw), rt:String(k.rt)});
  });
  await Promise.all(ks.map(fbRekapRT)).catch(() => {});
}
// Admin: hitung ulang semua RT dan hapus rekap yang sudah tidak ada (mis. setelah ganti nama dusun)
async function fbRebuildRekap(){
  const db = FBX.db;
  const [ps, old] = await Promise.all([db.collection('penduduk').get(), db.collection('rekap').get()]);
  const keys = {};
  ps.docs.forEach(d => { const p = d.data(); keys[fbRekapId(p)] = {dusun:p.dusun, rw:p.rw, rt:p.rt}; });
  await Promise.all(Object.values(keys).map(fbRekapRT));
  await fbBatchDelete(old.docs.filter(d => !keys[d.id]).map(d => d.ref));
}
async function fbRekapPublik(){
  const snap = await FBX.db.collection('rekap').get();
  const R = snap.docs.map(d => d.data());
  const sum = k => R.reduce((a, x) => a + (x[k] || 0), 0);
  const t = {jiwa:sum('jiwa'), kk:sum('kk'), l:sum('l'), p:sum('p'), belum:sum('belum'), kawin:sum('kawin'),
    ch:sum('ch'), cm:sum('cm'), bansos:sum('bansos'), datang:sum('datang'), pindah:sum('pindah'), dB:sum('dB'), pB:sum('pB')};
  t.kosong = t.jiwa - t.belum - t.kawin - t.ch - t.cm;
  const dusun = [...new Set(R.map(x => x.dusun))].sort().map(n => {
    const L = R.filter(x => x.dusun === n);
    const s = k => L.reduce((a, x) => a + (x[k] || 0), 0);
    return {nama:n, jiwa:s('jiwa'), kk:s('kk'), datang:s('datang'), pindah:s('pindah')};
  });
  const trend = {
    labels: R[0] ? R[0].labels : [],
    datang: [0,1,2,3,4,5].map(i => R.reduce((a, x) => a + ((x.tDatang || [])[i] || 0), 0)),
    pindah: [0,1,2,3,4,5].map(i => R.reduce((a, x) => a + ((x.tPindah || [])[i] || 0), 0))
  };
  const terbaru = R.map(x => x.updated).filter(Boolean).sort().pop();
  return {ok:true, updated: terbaru ? terbaru + ' WIB' : '', t, dusun, trend};
}

/* ---------- aksi (sama dengan nama aksi di Code.gs) ---------- */
const FBX_AKSI = {
  setLogo: async d => {
    const data = String(d.data || '');
    if(data !== '' && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(data) || data.length > 45000))
      throw new Error('Logo tidak valid atau terlalu besar');
    const target = String(d.target || '');
    if(target === 'admin'){
      if(!FBX.me.adm) throw fbDenied();
      await FBX.db.collection('settings').doc('logo_admin').set({value: data});
      return {};
    }
    const ref = await fbPetugasRef(target);
    if(!ref) throw new Error('Akun tidak ditemukan');
    await ref.update({logo: data});
    return {};
  },

  addPend: async d => {
    const row = fbClean(d.row);
    if(!fbOwn(row)) throw new Error('Bukan wilayah Anda');
    await fbTambahWarga(row);
    await fbTouch();
    await fbRekapAt([row]);
    return {};
  },

  delPend: async d => {
    const p = await fbHapusWarga(d.id).catch(e => { if(e.message === 'Data warga tidak ditemukan') return null; throw e; });
    if(p){ await fbTouch(); await fbRekapAt([p]); }
    return {};
  },

  setSk: async d => {
    const ref = FBX.db.collection('penduduk').doc(String(d.id));
    const s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Data warga tidak ditemukan');
    await ref.update({sk: String(d.sk)});
    await fbTouch();
    await fbRekapAt([s.data()]);
    return {};
  },

  addMutasi: async d => {
    const db = FBX.db, m = fbClean(d.row);
    if(!fbOwn(m)) throw new Error('Bukan wilayah Anda');
    if(m.jenis === 'Datang'){
      const pend = fbClean(d.pend);
      if(!fbOwn(pend)) throw new Error('Bukan wilayah Anda');
      await fbTambahWarga(pend);
      m.pendId = String(pend.id);
      await db.collection('mutasi').doc(String(m.id)).set(m);
    }else{
      m.snapshot = await fbHapusWarga(d.id);
      await db.collection('mutasi').doc(String(m.id)).set(m);
    }
    await fbTouch();
    await fbRekapAt([m]);
    return {};
  },

  addAduan: async d => {
    const row = fbClean(d.row);
    if(!fbOwn(row)) throw new Error('Bukan wilayah Anda');
    await FBX.db.collection('pengaduan').doc(String(row.id)).set(row);
    return {};
  },

  reply: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const ref = FBX.db.collection('pengaduan').doc(String(d.id));
    const s = await ref.get();
    if(s.exists) await ref.update({status: String(d.status || ''), balas: String(d.balas || '')});
    return {};
  },

  addDusun: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const row = fbClean(d.row);
    const dup = await FBX.db.collection('dusun').where('nama', '==', row.nama).limit(1).get();
    if(!dup.empty) throw new Error('Nama dusun sudah ada');
    await FBX.db.collection('dusun').doc(String(row.id)).set(row);
    return {};
  },

  renDusun: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const db = FBX.db, ref = db.collection('dusun').doc(String(d.id));
    const cur = await ref.get();
    if(!cur.exists) throw new Error('Dusun tidak ditemukan');
    const old = cur.data().nama, baru = String(d.nama || '');
    if(old === baru) return {};
    const dup = await db.collection('dusun').where('nama', '==', baru).limit(1).get();
    if(!dup.empty) throw new Error('Nama dusun sudah ada');
    for(const c of ['penduduk', 'pengaduan', 'petugas', 'mutasi', 'niks']){
      const s = await db.collection(c).where('dusun', '==', old).get();
      await fbBatchUpdate(s.docs, {dusun: baru});
    }
    await ref.update({nama: baru});
    await fbRebuildRekap();
    return {};
  },

  delDusun: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const db = FBX.db, ref = db.collection('dusun').doc(String(d.id));
    const s = await ref.get();
    if(!s.exists) return {};
    const nama = s.data().nama;
    for(const c of ['penduduk', 'pengaduan', 'petugas', 'mutasi']){
      const x = await db.collection(c).where('dusun', '==', nama).limit(1).get();
      if(!x.empty) throw new Error('Dusun masih dipakai data, tidak bisa dihapus');
    }
    await ref.delete();
    return {};
  },

  addPetugas: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const r = fbClean(d.row);
    const akun = String(r.akun || '').trim().toLowerCase();
    if(!fbValidAkun(akun)) throw new Error('Nama akun hanya huruf, angka, titik, strip, atau garis bawah');
    if(akun === 'admin') throw new Error('Nama akun "admin" dipakai untuk admin desa');
    const dup = await FBX.db.collection('petugas').where('akun', '==', akun).limit(1).get();
    if(!dup.empty) throw new Error('Nama akun sudah dipakai');
    const pin = String(r.pin || '');
    if(pin.length < 6) throw new Error('PIN minimal 6 karakter');
    // Buat akun login lewat instance Firebase kedua agar sesi admin tidak ikut berganti
    const sec = firebase.apps.find(a => a.name === 'sekunder') || firebase.initializeApp(FBX.cfg, 'sekunder');
    let uid;
    try{
      const c = await sec.auth().createUserWithEmailAndPassword(fbEmail(akun), pin);
      uid = c.user.uid;
      await sec.auth().signOut();
    }catch(e){
      if(e.code === 'auth/email-already-in-use') throw new Error('Nama akun sudah dipakai');
      if(e.code === 'auth/weak-password') throw new Error('PIN minimal 6 karakter');
      throw e;
    }
    await FBX.db.collection('petugas').doc(uid).set({
      akun, nama: String(r.nama || ''), jabatan: String(r.jabatan || 'RT'),
      dusun: String(r.dusun || ''), rw: String(r.rw || ''), rt: String(r.rt || ''),
      hp: String(r.hp || '').replace(/\D/g, ''), logo: '', terakhir: ''
    });
    return {};
  },

  resetPin: async () => {
    throw new Error('PIN tidak bisa diganti dari aplikasi. Hapus akun ini, lalu daftarkan ulang dengan PIN baru (lihat PANDUAN-FIREBASE).');
  },

  setHp: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const ref = await fbPetugasRef(d.akun);
    if(!ref) throw new Error('Akun tidak ditemukan');
    await ref.update({hp: String(d.hp || '').replace(/\D/g, '')});
    return {};
  },

  delPetugas: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const ref = await fbPetugasRef(d.akun);
    if(ref) await ref.delete();
    return {};
  },

  importPend: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const lst = Array.isArray(d.rows) ? d.rows : [];
    if(!lst.length) throw new Error('Tidak ada data untuk diimpor');
    if(lst.length > 2000) throw new Error('Maksimal 2000 baris per impor');
    const [niks, dus] = await Promise.all([FBX.db.collection('niks').get(), FBX.db.collection('dusun').get()]);
    const ada = new Set(niks.docs.map(x => x.id));
    const dsn = new Set(dus.docs.map(x => x.data().nama));
    const baru = [], skip = [];
    lst.forEach((r, i) => {
      const {baris: b, ...row} = r;
      const baris = b || (i + 1), nik = String(row.nik || '').trim();
      let why = '';
      if(!/^\d{16}$/.test(nik)) why = 'NIK harus 16 digit';
      else if(!/^\d{16}$/.test(String(row.nkk || ''))) why = 'No. KK harus 16 digit';
      else if(!String(row.nama || '').trim()) why = 'Nama kosong';
      else if(!dsn.has(row.dusun)) why = 'Dusun tidak terdaftar';
      else if(!/^\d{1,3}$/.test(String(row.rw || '')) || !/^\d{1,3}$/.test(String(row.rt || ''))) why = 'RW/RT tidak valid';
      else if(ada.has(nik)) why = 'NIK sudah terdaftar';
      if(why){ skip.push({baris, nik, alasan: why}); return; }
      ada.add(nik);
      baru.push({...fbClean(row), nik, id: String(row.id || fbNewId()), rw: String(row.rw), rt: String(row.rt)});
    });
    for(let i = 0; i < baru.length; i += 200){
      const b = FBX.db.batch();
      baru.slice(i, i + 200).forEach(x => {
        b.set(FBX.db.collection('penduduk').doc(x.id), x);
        b.set(FBX.db.collection('niks').doc(x.nik), {pid: x.id, dusun: x.dusun, rw: x.rw, rt: x.rt});
      });
      await b.commit();
    }
    if(baru.length){
      await FBX.db.collection('audit').add({waktu: fbStamp(), akun: FBX.me.akun || FBX.me.nama || '', aksi: 'impor', detail: 'Impor ' + baru.length + ' warga'}).catch(() => {});
      await fbTouch();
      await fbRekapAt(baru);
    }
    return {added: baru.length, skipped: skip};
  },

  addBantuan: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const nama = String(d.row && d.row.nama || '').trim();
    if(!nama) throw new Error('Isi nama jenis bantuan');
    const dup = await FBX.db.collection('bantuan').get();
    if(dup.docs.some(x => String(x.data().nama).toLowerCase() === nama.toLowerCase())) throw new Error('Jenis bantuan sudah ada');
    const id = String(d.row.id || fbNewId());
    await FBX.db.collection('bantuan').doc(id).set({id, nama});
    return {};
  },

  delBantuan: async d => {
    if(!FBX.me.adm) throw fbDenied();
    const ref = FBX.db.collection('bantuan').doc(String(d.id));
    const s = await ref.get();
    if(!s.exists) return {};
    const nama = s.data().nama;
    const dipakai = await FBX.db.collection('penduduk').where('bn', 'array-contains', nama).limit(1).get();
    if(!dipakai.empty) throw new Error('Masih dipakai data warga, tidak bisa dihapus');
    await ref.delete();
    return {};
  },

  addPeristiwa: async d => {
    const row = fbClean(d.row || {});
    if(!fbOwn(row)) throw new Error('Bukan wilayah Anda');
    const db = FBX.db, pid = String(row.pendId || ''), pasId = String(row.pasanganPendId || '');
    // Kematian: warga dikeluarkan dari data penduduk (sama seperti pindah keluar)
    if(row.jenis === 'Kematian' && pid){
      const dihapus = await fbHapusWarga(pid).catch(e => { if(e.message === 'Data warga tidak ditemukan') return null; throw e; });
      if(dihapus) row.snapshot = dihapus; // untuk dipulihkan jika catatan dihapus
    }
    // Pernikahan / perceraian: ubah status perkawinan hanya untuk warga yang ada di wilayah ini
    if(row.jenis === 'Pernikahan' || row.jenis === 'Perceraian'){
      const sk = row.jenis === 'Pernikahan' ? 'Menikah' : 'Cerai Hidup';
      for(const id of [pid, pasId].filter(Boolean)){
        const ref = db.collection('penduduk').doc(id), s = await ref.get();
        if(s.exists && fbOwn(s.data())){
          row.prevSk = row.prevSk || {};
          row.prevSk[id] = s.data().sk || '';
          await ref.update({sk});
        }
      }
    }
    await db.collection('peristiwa').doc(String(row.id)).set(row);
    await fbTouch();
    await fbRekapAt([row]);
    return {};
  },

  lampiran: async d => {
    const ref = FBX.db.collection('pengaduan').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Pengaduan tidak ditemukan');
    const q = await ref.collection('lampiran').orderBy('dibuat').get();
    return {lampiran: fbDocs(q)};
  },

  addLampiran: async d => {
    const ref = FBX.db.collection('pengaduan').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Pengaduan tidak ditemukan');
    const row = fbClean(d.row || {});
    if(!FBX_LAMP_TIPE.includes(row.tipe)) throw new Error('Format tidak didukung: foto, PDF, DOC, atau DOCX');
    if(!String(row.data || '').startsWith('data:' + row.tipe + ';base64,')) throw new Error('Berkas tidak valid');
    if(String(row.data).length > FBX_LAMP_MAKS) throw new Error('Berkas terlalu besar');
    const lid = String(row.id || fbNewId());
    const b = FBX.db.batch();
    b.set(ref.collection('lampiran').doc(lid), {
      nama: String(row.nama || 'berkas').slice(0, 120), tipe: row.tipe, ukuran: Number(row.ukuran) || 0,
      data: row.data, dibuat: fbStamp(), oleh: FBX.me.akun || FBX.me.nama || ''
    });
    b.update(ref, {jumlahLampiran: firebase.firestore.FieldValue.increment(1)});
    await b.commit();
    return {};
  },

  delLampiran: async d => {
    const ref = FBX.db.collection('pengaduan').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Pengaduan tidak ditemukan');
    const lref = ref.collection('lampiran').doc(String(d.lid || '')), ls = await lref.get();
    if(!ls.exists) return {};
    const b = FBX.db.batch();
    b.delete(lref);
    b.update(ref, {jumlahLampiran: firebase.firestore.FieldValue.increment(-1)});
    await b.commit();
    return {};
  },

  updPengaduan: async d => {
    const ref = FBX.db.collection('pengaduan').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Pengaduan tidak ditemukan');
    const x = fbClean(d.row || {}), judul = String(x.judul || '').trim(), isi = String(x.isi || '').trim();
    if(!judul || !isi) throw new Error('Judul dan isi tidak boleh kosong');
    await ref.update({judul, isi});
    return {};
  },

  delPengaduan: async d => {
    const ref = FBX.db.collection('pengaduan').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists) return {};
    if(!fbOwn(s.data())) throw new Error('Bukan wilayah Anda');
    const lamp = await ref.collection('lampiran').get();
    await fbBatchDelete(lamp.docs.map(x => x.ref));
    await ref.delete();
    return {};
  },

  updPeristiwa: async d => {
    const ref = FBX.db.collection('peristiwa').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Data tidak ditemukan');
    const old = s.data(), x = fbClean(d.row || {});
    const upd = {tgl: String(x.tgl || old.tgl), pasangan: String(x.pasangan || ''), ket: String(x.ket || '')};
    if(!old.pendId) upd.nama = String(x.nama || '').trim() || old.nama; // nama warga dari data penduduk diubah lewat menu Ubah warga
    await ref.update(upd);
    await fbTouch();
    return {};
  },

  delPeristiwa: async d => {
    const db = FBX.db, ref = db.collection('peristiwa').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists) return {};
    const r = s.data();
    if(!fbOwn(r)) throw new Error('Bukan wilayah Anda');
    if(r.jenis === 'Kematian') await fbPulihWarga(r.snapshot);
    if(r.jenis === 'Pernikahan' || r.jenis === 'Perceraian'){
      for(const [id, sk] of Object.entries(r.prevSk || {})){
        const pr = db.collection('penduduk').doc(id), ps = await pr.get();
        if(ps.exists && fbOwn(ps.data())) await pr.update({sk});
      }
    }
    await ref.delete();
    await fbTouch();
    await fbRekapAt([r]);
    return {};
  },

  updMutasi: async d => {
    const ref = FBX.db.collection('mutasi').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Data tidak ditemukan');
    const old = s.data(), x = fbClean(d.row || {});
    const upd = {tgl: String(x.tgl || old.tgl), asal: String(x.asal || ''), tujuan: String(x.tujuan || ''), ket: String(x.ket || '')};
    await ref.update(upd);
    await fbTouch();
    await fbRekapAt([{...old, ...upd}]);
    return {};
  },

  delMutasi: async d => {
    const db = FBX.db, ref = db.collection('mutasi').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists) return {};
    const m = s.data();
    if(!fbOwn(m)) throw new Error('Bukan wilayah Anda');
    // Kedatangan: warga yang ditambahkan ikut dihapus. Kepindahan: warga dikembalikan.
    if(m.jenis === 'Datang' && m.pendId) await fbHapusWarga(m.pendId).catch(() => null);
    if(m.jenis === 'Pindah' && m.snapshot) await fbPulihWarga(m.snapshot);
    await ref.delete();
    await fbTouch();
    await fbRekapAt([m]);
    return {};
  },

  updPend: async d => {
    const ref = FBX.db.collection('penduduk').doc(String(d.id || '')), s = await ref.get();
    if(!s.exists || !fbOwn(s.data())) throw new Error('Data warga tidak ditemukan');
    const old = s.data(), x = fbClean(d.row || {});
    const nama = String(x.nama || '').trim();
    if(!nama) throw new Error('Nama kosong');
    if(!/^\d{16}$/.test(String(x.nkk || ''))) throw new Error('No. KK harus 16 digit');
    const upd = {
      nkk: String(x.nkk), hub: String(x.hub || ''), nama, tl: String(x.tl || ''), tg: String(x.tg || old.tg),
      jk: String(x.jk || old.jk), ay: String(x.ay || ''), ib: String(x.ib || ''), pk: String(x.pk || ''),
      pd: String(x.pd || ''), ag: String(x.ag || ''), al: String(x.al || ''), sk: String(x.sk || ''),
      bn: Array.isArray(x.bn) && x.bn.length ? x.bn : ['Tidak ada']
    };
    await ref.update(upd);
    await fbTouch();
    await fbRekapAt([{...old, ...upd}]);
    return {};
  },

  audit: async () => {
    if(!FBX.me.adm) throw fbDenied();
    const s = await FBX.db.collection('audit').orderBy('waktu', 'desc').limit(300).get();
    return {audit: fbDocs(s)};
  }
};
