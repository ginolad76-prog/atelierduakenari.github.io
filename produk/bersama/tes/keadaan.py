# Dari akar repo: python produk/bersama/tes/keadaan.py <kelompok> : memotret keadaan halaman dengan server palsu (stub.test / config kosong). Tidak menyentuh database asli.
import json,sys,re,threading,functools,http.server,os
from datetime import datetime,timedelta,timezone
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
class S(http.server.ThreadingHTTPServer): request_queue_size=256
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
s=S(('127.0.0.1',0),functools.partial(H,directory='.')); threading.Thread(target=s.serve_forever,daemon=True).start(); B=f'http://127.0.0.1:{s.server_port}/produk/'
OUT='keadaan/'; os.makedirs(OUT,exist_ok=True); K=sys.argv[1]
now=datetime.now(timezone(timedelta(hours=8))); d=lambda n:(now+timedelta(days=n)).strftime('%Y-%m-%dT10:00:00+08:00'); iso=now.isoformat()
STUB="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"; KOSONG='window.UNDANGAN_CONFIG={};'
PIX='<svg xmlns="http://www.w3.org/2000/svg" width="700" height="1050"><rect width="700" height="1050" fill="#b98"/></svg>'
UK={'hp':(360,740),'ipad':(820,1180),'lebar':(1440,900)}
UKUR=r"""()=>{const v=e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true})&&!e.closest('[aria-hidden=true],svg');const L=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&v(e)});const n=e=>(e.innerText||e.getAttribute('aria-label')||e.tagName).trim().replace(/\s+/g,' ').slice(0,26);
return {lebih:document.documentElement.scrollWidth-innerWidth,kecil:[...new Set(L.filter(e=>[...e.childNodes].some(t=>t.nodeType==3&&t.data.trim())&&parseFloat(getComputedStyle(e).fontSize)<13.5).map(e=>parseFloat(getComputedStyle(e).fontSize).toFixed(0)+' '+n(e)))].slice(0,5),
sempit:[...new Set(L.filter(e=>e.matches('button,a.btn,a.tombol,select,summary,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])')&&(e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5)).map(e=>Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)+' '+n(e)))].slice(0,5),
potong:[...new Set(L.filter(e=>[...e.childNodes].some(t=>t.nodeType==3&&t.data.trim())&&(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflowX!='visible'&&!e.matches('input,select,textarea'))).map(n))].slice(0,5),
hurufAsing:[...new Set(L.filter(e=>[...e.childNodes].some(t=>t.nodeType==3&&t.data.trim())).map(e=>getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g,'')))].filter(f=>!/Jost|DM Serif|Cormorant|Alex/.test(f)).slice(0,5),
kamu:(document.body.innerText.match(/\b(kamu|anda|\w+mu)\b/gi)||[]).filter(x=>!/^(tamu|kamu$)/i.test(x)||/^(kamu|anda)$/i.test(x)).slice(0,5)}}"""
def buka(b,u,uk,cfg,api=None,awal='',izin=True,**k):
    c=b.new_context(viewport={'width':UK[uk][0],'height':UK[uk][1]},reduced_motion='reduce',service_workers='block',**k); g=c.new_page(); g.err=[]; g.set_default_timeout(6000)
    g.on('pageerror',lambda e:g.err.append(str(e)[:90])); g.on('dialog',lambda x:x.dismiss())
    def r(q):
        z=q.request.url
        if z.split('?')[0].endswith('undangan-digital/config.js'): return q.fulfill(body=cfg,content_type='text/javascript')
        if z.startswith('https://stub.test'):
            if q.request.method=='OPTIONS': return q.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'})
            return api(q) if api else q.abort()
        if 'images.unsplash' in z: return q.fulfill(content_type='image/svg+xml',body=PIX)
        q.continue_() if z.startswith((B[:-7],'data:','blob:')) else q.abort()
    c.route('**/*',r)
    if awal: g.add_init_script(awal)
    g.goto(B+u,wait_until='load'); g.wait_for_timeout(1300); return g
J=lambda q,x,st=200:q.fulfill(status=st,json=x,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'})
fn=lambda q:q.request.url.split('/rpc/')[-1].split('?')[0] if '/rpc/' in q.request.url else ''
def foto(g,n,uk,penuh=True):
    m=g.evaluate(UKUR)
    if isinstance(penuh,str): g.locator(penuh).screenshot(path=f'{OUT}{n}~{uk}.png'); print(n,uk,json.dumps({**m,'galat':g.err},ensure_ascii=False),flush=True); return
    h=min(g.evaluate('document.documentElement.scrollHeight'),2600) if penuh else UK[uk][1]
    g.screenshot(path=f'{OUT}{n}~{uk}.png',full_page=penuh and h>UK[uk][1],**({'clip':{'x':0,'y':0,'width':UK[uk][0],'height':h}} if penuh and h>UK[uk][1] else {}))
    if uk=='hp': g.set_viewport_size({'width':320,'height':640}); g.wait_for_timeout(250); m['lebih320']=g.evaluate('document.documentElement.scrollWidth-innerWidth')
    print(n,uk,json.dumps({a:x for a,x in {**m,'galat':g.err}.items() if x and not (a=='lebih320' and x<0)},ensure_ascii=False),flush=True)
def klik(*q):
    def f(g):
        for x in q:
            if isinstance(x,(int,float)): g.wait_for_timeout(x)
            elif isinstance(x,tuple): g.locator(x[0]).first.fill(x[1])
            elif x.startswith('js:'): g.evaluate(x[3:])
            else: g.locator(x).first.click()
        g.wait_for_timeout(700)
    return f
# ---------- data ----------
EV=dict(names=['Rina','Fajar'],date='2027-06-06T09:00:00+08:00',city='Samarinda',theme={},paket={'qr-digicam':{},'buku-tamu-digital':{},'kuis-pengantin':{}},rundown=[{'time':'09.00','title':'Akad nikah'},{'time':'11.00','title':'Resepsi'}])
KD=[]  # (nama, url, cfg, api, awal, aksi, ukuran)
def t(n,u,cfg=KOSONG,api=None,awal='',aksi=None,uk=('hp','lebar'),penuh=True): KD.append((n,u,cfg,api,awal,aksi,uk,penuh))
KK="localStorage.setItem('cb-kode',JSON.stringify('kru12345'))"
if K=='kru':
    tg=lambda **x:{'id':'t1','tanggal':d(5)[:10],'peran':'booth','honor':250000,'tempat':'Gedung Wisma Contoh','kumpul':'06.30','status':'ditawarkan','bisa_ubah':True,'buka':d(4)[:10],'brief':None,**x}
    br=dict(acara='Rina & Fajar',pakaian='Batik marun, sepatu tertutup',jam_masuk='07.00',jam_mulai='09.00',jam_bongkar='14.00',posisi='Kiri pelaminan',colokan='Dua, di belakang panggung',sinyal='lemah',peta='https://maps.google.com/x',pj_wa='6281234567890',pj_nama='Bu Sari',catatan='Masuk lewat pintu samping.',tas=[{'nama':'Tas iPadBooth'}],sampai=None,sampai_hp=None,jarak=None,laporan_waktu=None,alat_ok=None)
    data=lambda *a:{'nama':'Andi','sekarang':iso,'tugas':list(a),'riwayat':[{'tanggal':d(-20)[:10],'peran':'booth','honor':250000,'dibayar':True},{'tanggal':d(-6)[:10],'peran':'digicam','honor':200000,'dibayar':False}]}
    a=lambda x:(lambda q:J(q,x))
    t('kru-tawaran','kru-acara/',STUB,a(data(tg())),KK); t('kru-diterima','kru-acara/',STUB,a(data(tg(status='diterima'))),KK)
    t('kru-brief','kru-acara/',STUB,a(data(tg(status='diterima',brief=br))),KK,uk=('hp','ipad','lebar')); t('kru-sampai','kru-acara/',STUB,a(data(tg(status='diterima',brief={**br,'sampai':iso,'sampai_hp':iso,'jarak':40}))),KK,uk=('hp',))
    t('kru-beres','kru-acara/',STUB,a(data(tg(status='diterima',peran='telepon',brief={**br,'sampai':iso,'sampai_hp':iso,'jarak':40,'laporan_waktu':iso,'alat_ok':True}))),KK,uk=('hp',))
    t('kru-kosong','kru-acara/',STUB,a({**data(),'riwayat':[]}),KK); t('kru-putus','kru-acara/',STUB,None,KK); t('kru-kode-salah','kru-acara/',STUB,lambda q:J(q,{'message':'Kode kru salah'},400),'',klik(('#kode','salah99'),'button[type=submit]'))
    t('kru-rusak','kru-acara/rusak.html')
    U='00000000-0000-4000-8000-00000000000'
    brg=[{'id':U+str(i),'nama':n,'jumlah':j,'foto':None,'catatan':''} for i,(n,j) in enumerate([('iPad gen 11',1),('Kabel USB-C 2 meter',2),('Printer foto',1)],1)]
    cb={'nama':'Andi','sekarang':iso,'jadwal':[{'id':'j1','nama':'Sebelum acara'},{'id':'j2','nama':'Sesudah acara'}],'acara':[{'id':'a1','nama':'Rina & Fajar','tanggal':d(5)}],'tas':[{'id':U+'8','nama':'Tas iPadBooth','tempat':'Lemari depan','barang':brg,'terakhir':iso,'patokan':None,'foto_patokan':None},{'id':U+'9','nama':'Tas Halo Pengantin','tempat':'Rak atas','barang':brg[:2],'terakhir':None,'patokan':None,'foto_patokan':None}]}
    t('barang-daftar','cek-barang/',STUB,a(cb),KK); t('barang-cek','cek-barang/#tas/'+U+'8',STUB,a(cb),KK); t('barang-kosong','cek-barang/',STUB,a({**cb,'tas':[]}),KK); t('barang-putus','cek-barang/',STUB,None,KK); t('barang-kode-salah','cek-barang/',STUB,lambda q:J(q,{'message':'Kode kru salah'},400),KK)
if K=='kuis':
    q0={'teks':'Di mana Rina dan Fajar pertama kali bertemu?','pilihan':['Kampus','Kantor','Kafe Tepian Mahakam','Pernikahan teman'],'mulai':(now-timedelta(seconds=6)).isoformat()}
    st=lambda tahap,saya={},**x:{'tahap':tahap,'soal_ke':1,'total':8,'baca':3,'jawab':600,'peserta':42,'siap':True,'dijawab':18,'sekarang':iso,'judul':'Kuis Rina & Fajar','names':['Rina','Fajar'],'soal':q0,'saya':{'nama':'Meja 3','skor':0,'pilih':None,'benar':None,'peringkat':4,'kode':'KNR42',**saya},**x}
    a=lambda x:(lambda q:J(q,{'get_event':EV,'kuis_status':x,'kuis_juara':[{'nama':'Meja 3','skor':3900,'kode':'KNR42'}]}.get(fn(q),{})))
    N="localStorage.setItem('kuis-sesi',JSON.stringify('abcdefghij1234567890'))"
    for n,x in [('nama',{**st('tunggu'),'saya':None}),('terdaftar',st('tutup')),('tunggu',st('tunggu')),('soal',st('soal')),('terkirim',st('soal',{'pilih':2})),('benar',st('kunci',{'pilih':2,'benar':True,'skor':950},benar=2)),('salah',st('kunci',{'pilih':0,'benar':False},benar=2)),('juara',st('juara',{'skor':3900,'peringkat':1},juara=[1,2,3])),('selesai',st('selesai',{'skor':300,'peringkat':18},juara=[1,2,3])),('tidakada',None)]: t('kuis-'+n,'kuis-pengantin/?e=acara-uji',STUB,a(x),N,uk=('hp','lebar') if n in('soal','juara') else ('hp',))
    for n,x in [('tutup',st('tutup')),('soal',st('soal')),('juara',st('juara'))]: t('kuiskru-'+n,'kuis-pengantin/kru/?e=acara-uji',STUB,a(x),"localStorage.setItem('kuis-kode:acara-uji',JSON.stringify('kunci12345'));localStorage.setItem('kuis-kunci:acara-uji',JSON.stringify('kunci12345'))",uk=('hp',))
    lb=lambda q:J(q,{'get_event':EV,'layar_baca':{'keadaan':[{'peran':'utama','mode':'diam','versi':1}],'undian':None}}.get(fn(q),{}))
    t('remote-masuk','layar-acara/remote/?e=acara-uji',STUB,lb); t('remote-tanpa','layar-acara/remote/'); t('remote-kendali','layar-acara/remote/?e=acara-uji',STUB,lb,"localStorage.setItem('layar-remote:acara-uji','kru12345')",uk=('hp','ipad','lebar'))
    bayar=lambda st_,tag,**x:(lambda q:J(q,{'pesanan_klien':{'status':st_,'klien':'Rina Kusumawardhani','acara':'Rina & Fajar','tanggal':d(40)[:10],'ditahan_sampai':d(3)[:10],'rekening':'BANK CONTOH 000 a.n. CONTOH','aturan_batal':'Contoh aturan batal.','contoh':False,'paket':[],'tagihan':tag,**x},'kuesioner_klien':None,'catin_ada':False}.get(fn(q),{})))
    T=lambda i,j,n,b=[]: {'id':i,'judul':j,'jumlah':n,'nomor':'INV-'+i,'dibuat':d(-4)[:10],'jatuh_tempo':d(3)[:10],'bayar':b,'masuk':sum(x['jumlah'] for x in b)}
    LN=[{'id':'b1','jumlah':4000000,'cara':'transfer','tanggal':d(-2)[:10],'status':'cocok','nomor':'KW-1'}]
    t('nota-ditahan','pesanan/#t=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1',STUB,bayar('ditahan',[T('1','DP 50%',4000000),T('2','Pelunasan',4000000)])); t('nota-terkunci','pesanan/#t=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1',STUB,bayar('terkunci',[T('1','DP 50%',4000000,LN),T('2','Pelunasan',4000000)]),uk=('hp',)); t('nota-batal','pesanan/#t=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1',STUB,bayar('batal',[T('1','DP 50%',4000000)]),uk=('hp',)); t('nota-tautan','pesanan/',STUB,None); t('nota-putus','pesanan/#t=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1',STUB,None,uk=('hp',))
    PJ='Raden Ajeng Kartika Ayuningtyas Kusumaningrum'; t('layar-undian','layar-acara/?e=acara-uji',STUB,lambda q:J(q,{'get_event':EV,'layar_baca':{'undian':{'id':1,'hadiah':'Blender','nama':PJ},'keadaan':[{'peran':'utama','mode':'undian','versi':5}]}}.get(fn(q),{})),uk=('lebar',),penuh=False)
    t('tv-juara','kuis-pengantin/tv/?e=acara-uji',STUB,lambda q:J(q,{'get_event':EV,'kuis_status':st('juara',juara=[{'nama':PJ[:30],'skor':4200},{'nama':'Meja 3','skor':3900},{'nama':'Muhammad Abdurrahman Wicaksono','skor':3100}])}.get(fn(q),{})),uk=('lebar',),penuh=False); t('tv-tunggu','kuis-pengantin/tv/?e=acara-uji',STUB,lambda q:J(q,{'get_event':EV,'kuis_status':st('tunggu')}.get(fn(q),{})),uk=('lebar',),penuh=False)
if K=='tamu':
    D='qr-digicam/?uji=1&e=contoh-rumah-kenari'
    t('digicam-izin',D); t('digicam-kamera',D,aksi=klik('#agree',900),uk=('hp','ipad'),penuh=False); t('digicam-album-kosong',D,aksi=klik('#agree',900,'js:document.querySelector("#strip").click()',300,"js:document.querySelector('#album').hidden&&[...document.querySelectorAll('#cam button')].find(b=>/album/i.test(b.innerText+b.ariaLabel))?.click()"),uk=('hp',))
    t('digicam-album','qr-digicam/?uji=1&e=contoh-rumah-kenari',aksi=klik('#agree',900,'#shutter',1800,'#shutter',1800,'js:document.querySelector("#strip-items button,#strip button,#strip")?.click()'),uk=('hp','lebar'))
    t('digicam-diblokir','qr-digicam/?uji=1&e=contoh-rumah-kenari',aksi=klik("js:document.querySelectorAll('body>section,main>section').forEach(x=>x.hidden=true);document.querySelector('#blocked').hidden=false"),uk=('hp',))
    t('digicam-tanpa-acara','qr-digicam/?e=tidak-ada',uk=('hp',)); t('kartu-meja','qr-digicam/kartu/?e=contoh-rumah-kenari&k=abc12345'); t('digicam-moderasi','qr-digicam/moderasi/?e=contoh-rumah-kenari')
    t('kenangan','tamu/?uji=1&e=contoh-rumah-kenari',uk=('hp','ipad','lebar')); t('kenangan-gagal','tamu/?uji=1&e=tidak-ada',uk=('hp',))
    c='undangan-digital/tamu-catin/?contoh=1'; pin=klik("js:(()=>{const p=document.querySelector('#pin');const m=document.querySelector('#pin-contoh').innerText.match(/\\d{4,6}/);p.value=m?m[0]:'1234';p.dispatchEvent(new Event('input',{bubbles:true}));if(!document.querySelector('#layar-pin').hidden)document.querySelector('#form-pin').requestSubmit()})()",900)
    t('catin-pin',c); t('catin-pin-salah',c,aksi=klik(('#pin','0000'),"js:document.querySelector('#layar-pin').hidden||document.querySelector('#form-pin').requestSubmit()",600),uk=('hp',)); t('catin-daftar',c,aksi=pin,uk=('hp','ipad','lebar'))
    t('catin-rinci',c,aksi=lambda g:(pin(g),g.locator('#daftar button').first.click(),g.wait_for_timeout(500)),uk=('hp','lebar'),penuh=False)
    t('kirim-isi','undangan-digital/kirim/?e=contoh-gebyok-asri&n=Pak%20Joko',aksi=lambda g:(g.locator('textarea').first.fill('Bapak Rudi & Keluarga\nTante Rina\nRaden Ajeng Kartika Ayuningtyas Kusumaningrum') if g.locator('textarea:visible').count() else None,g.wait_for_timeout(500)))
    z='serah-terima/?d=contoh-gebyok-asri'
    t('serah-pin',z,uk=('hp','ipad','lebar')); t('serah-pin-salah',z,aksi=klik(('#pin','999999'),'#pin-form button'),uk=('hp',)); t('serah-isi',z+'&pin=123456',aksi=klik(1500),uk=('hp','lebar')); 
    for i in ('film','album','voice','thanks','ulasan'): t('serah-'+i,z+'&pin=123456',aksi=klik(1200,f"js:document.querySelector('#{i}').scrollIntoView()",900),uk=('hp','lebar'),penuh=False)
    t('serah-foto-besar',z+'&pin=123456',aksi=klik(1200,"js:document.querySelector('#grid button').click()",600),uk=('hp','lebar'),penuh=False); t('serah-pemilik','serah-terima/pemilik.html'); t('serah-pemilik-masuk','serah-terima/pemilik.html',STUB,lambda q:J(q,{},401)); t('serah-gagal','serah-terima/?d=x',STUB)
if K=='halo':
    G='telepon-pesan-suara/?e=contoh-rumah-kenari'; go=lambda n:klik(f"js:document.querySelectorAll('[data-screen]').forEach(x=>x.hidden=x.dataset.screen!=='{n}')")
    t('halo-awal',G,uk=('hp','ipad','lebar'),penuh=False); t('halo-mulai',G,aksi=klik('#start'),uk=('hp','ipad'),penuh=False)
    for n in ('izin','ringing','record','review','saved','error','setup','fail'): t('halo-'+n,G,aksi=go(n),uk=('hp','ipad'),penuh=False)
    t('halo-kru',G,aksi=klik("js:document.querySelector('#list-dlg').showModal()"),uk=('hp','ipad'),penuh=False)
    t('jauh','telepon-pesan-suara/jauh/?e=contoh-rumah-kenari'); t('dengar-kosong','telepon-pesan-suara/dengar/?e=contoh-rumah-kenari&t=abc',uk=('hp',)); t('pengantin','telepon-pesan-suara/pengantin/?e=contoh-rumah-kenari'); t('tanda','telepon-pesan-suara/tanda/?e=contoh-rumah-kenari'); t('halo-pemilik','telepon-pesan-suara/pemilik/')
if K=='lagu':
    for n in ('','pemutar/','remote/','kelola/','pribadi/'): t('lagu-'+(n.strip('/') or 'tamu'),'vinyl-player/'+n+'?contoh=1&e=contoh-gebyok-asri&acara=contoh',uk=('hp','ipad','lebar'))
    p='vinyl-player/pribadi/?contoh=1'
    for n in ('antrean','timer'): t('pribadi-'+n,p,aksi=klik('js:document.querySelector("#'+n+'").click()'),uk=('hp','lebar'),penuh=False)
    t('pribadi-tv',p,aksi=klik('js:document.querySelector("#layar").click()',800),uk=('hp','lebar'),penuh=False); t('lagu-gagal','vinyl-player/?acara=tidak-ada',uk=('hp','lebar')); t('kelola-masuk','vinyl-player/kelola/',STUB)
if K.startswith('dasbor'):
    src=open('produk/pemilik/tes/uji-tata-letak.py',encoding='utf-8').read(); src=src[src.index("d = lambda"):src.index("hasil = []")]; ns={'json':json,'now':now,'timedelta':timedelta}; exec(src,ns)
    SES="localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))"
    def srv(q):
        class R:  # tambah kepala CORS
            request=q.request
            def fulfill(self,**k): h={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-expose-headers':'*',**k.pop('headers',{})}; q.fulfill(headers=h,**k)
        ns['server'](R())
    if K=='dasbor1':
        for h in ('beranda','calon','kalender','acara','akun','uji','produk'): t('dasbor-'+h,'pemilik/#'+h,STUB,srv,SES)
        t('dasbor-kosong','pemilik/#beranda',STUB,lambda q:J(q,'pemilik' if fn(q)=='peran_saya' else []),SES); t('dasbor-manajer','pemilik/#beranda',STUB,lambda q:J(q,'manajer') if fn(q)=='peran_saya' else srv(q),SES,uk=('hp',)); t('dasbor-putus','pemilik/',STUB,None,SES); t('dasbor-500','pemilik/',STUB,lambda q:J(q,{'message':'x'},500),SES,uk=('hp',)); t('dasbor-masuk','pemilik/',STUB,None,uk=('hp','ipad')); t('dasbor-masuk-salah','pemilik/',STUB,lambda q:J(q,{'error_description':'Invalid login credentials','msg':'Invalid login credentials'},400),'',klik(('input[type=email]','a@contoh.test'),('input[type=password]','salahsalah'),'#v-masuk .tombol.utama'),uk=('hp',))
    else:
        for h in ('pantau','tamu','isi','atur','tema','kru','uang','kuis','alat','riwayat'): t('acara-'+h,'pemilik/#acara/rina-budi/'+h,STUB,srv,SES)
    t('barang-ringkas','cek-barang/pemilik.html',STUB,lambda q:J(q,{'masalah':[],'belum':[{'jadwal':'Sebelum acara','tas':'Tas iPadBooth'}],'cek':[]}) if 'cb_ringkas' in q.request.url else srv(q),SES) if K=='dasbor1' else None
if K=='web':
    isi=lambda x,y:(lambda g:(g.fill('#n1',x),g.fill('#n2',y),g.wait_for_timeout(600),[i.scroll_into_view_if_needed() or g.wait_for_timeout(120) for i in g.locator('#layanan .lay[open] img').all()],g.evaluate("document.querySelector('#layanan').scrollIntoView()"),g.wait_for_timeout(500)))
    def buka5(g): isi('Rina','Fajar')(g); g.locator('#nama-kalian button').click() if g.locator('#nama-kalian button').is_visible() else None; g.wait_for_timeout(500); [i.scroll_into_view_if_needed() or g.wait_for_timeout(150) for i in g.locator('#layanan img').all()]
    LAY='#layanan'
    for n,a in (('asal',lambda g:[i.scroll_into_view_if_needed() or g.wait_for_timeout(120) for i in g.locator('#layanan img').all()]),('nama',buka5),('nama-panjang',lambda g:(buka5(g),isi('Raden Ajeng Kartika Ayu','Muhammad Abdurrahman W')(g)))): t('web-'+n,'../website/',aksi=a,uk=('hp','ipad','lebar'),penuh=LAY)
    t('web-404','../tidak-ada/../404.html',uk=('hp','lebar'))
with sync_playwright() as pw:
    b=pw.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome',executable_path=os.environ.get('CHROME') or None,args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    for n,u,cfg,api,awal,aksi,uk,penuh in KD:
        for k in uk:
            g=None
            try:
                g=buka(b,u,k,cfg,api,awal); 
                try: aksi and aksi(g)
                except Exception as e: print('! AKSI',n,k,str(e)[:130].replace('\n',' '),flush=True)
                foto(g,n,k,penuh)
            except Exception as e: print('! GAGAL',n,k,str(e)[:140].replace('\n',' '),flush=True)
            if g: g.context.close()
    b.close()
os._exit(0) # selalu 0: ini pemotret untuk dilihat mata, bukan uji lulus/gagal
