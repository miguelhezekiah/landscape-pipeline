// ==== English or Indonesian, for both sites. Runs before map.js. The code is written in English, and tr() gives the
// Indonesian for a text on screen. A text that isn't in the list stays as it is, so names and notes are never changed.
const LANG_AT = (location.pathname.startsWith('/landscape') ? 'landscape:' : '') + 'lang';
const LANG = (() => { let l; try { l = localStorage.getItem(LANG_AT); } catch { /* the device's language */ } return l === 'id' || l === 'en' ? l : /^(id|in)\b/i.test(navigator.language || '') ? 'id' : 'en'; })();
const ID = LANG === 'id', LOCALE = ID ? 'id-ID' : 'en-GB';
const count = (v) => Math.round(v).toLocaleString(ID ? 'id' : 'en'), dec = (v, n = 1) => (+v).toFixed(n).replace('.', ID ? ',' : '.');
const setLang = (l) => { try { localStorage.setItem(LANG_AT, l); } catch { /* only this page */ } location.reload(); };
const WORK_ID = { Watered: 'Penyiraman', Pruned: 'Pemangkasan', Cleaned: 'Pembersihan', Mowed: 'Potong rumput', Weeded: 'Cabut gulma', Fertilised: 'Pemupukan', Planted: 'Penanaman', Repaired: 'Perbaikan', Other: 'Lainnya' };
const WORDS = Object.fromEntries(!ID ? [] : `
Landscape|Lanskap
Page|Halaman
Pages|Halaman
Language|Bahasa
Map|Peta
Reports|Laporan
Undo|Urungkan
Redo|Ulangi
Open|Buka
Save|Simpan
Download GeoJSON|Unduh GeoJSON
A file with your drawings, for QGIS or as a copy|File berisi gambar Anda, untuk QGIS atau sebagai salinan
Put your beds, trees and buildings on the real map|Masukkan bedeng, pohon, dan bangunan Anda ke peta asli
Drawing tools|Alat gambar
Site map|Peta lokasi
Zoom in|Perbesar
Zoom out|Perkecil
Whole site|Seluruh lokasi
Size in metres|Ukuran dalam meter
Finish shape|Selesaikan bentuk
Shade|Bayangan
Shade view|Tampilan bayangan
Off|Mati
At a time|Pada jam tertentu
Sun hours|Jam sinar matahari
Month|Bulan
Time|Jam
6 h or more|6 jam atau lebih
3–6 h|3–6 jam
Under 3 h|Di bawah 3 jam
Assumes clear sky, flat ground and dense crowns.|Dengan anggapan langit cerah, tanah datar, dan tajuk rapat.
Side panel|Panel samping
To do|Tugas
Selected|Terpilih
Plants|Tanaman
Plant|Tanaman
Plant:|Tanaman:
Select|Pilih
Rectangle|Persegi
Circle|Lingkaran
Ring|Cincin
Polygon|Poligon
Freehand|Bebas
Tree|Pohon
Measure|Ukur
Edit shape|Ubah bentuk
Cut a hole|Buat lubang
Use the QGIS outline|Pakai garis dari QGIS
Change the outline of a bed, planting or building (E)|Ubah garis bedeng, tanaman, atau bangunan (E)
Click the bed, planting or building you want to edit.|Klik bedeng, tanaman, atau bangunan yang ingin diubah.
This layer is locked. Unlock it under Layers.|Lapisan ini terkunci. Buka kuncinya di Lapisan.
Drag a corner to move it, or a dot to add one.|Geser sudut untuk memindahkannya, atau titik untuk menambah sudut.
Draw as|Gambar sebagai
Planting|Tanaman
Building|Bangunan
Straight|Lurus
Angled|Miring
Height|Tinggi
Crown|Tajuk
Place|Letak
One|Satu
Row|Baris
Fill area|Isi area
Spacing|Jarak
Snap|Tempel
Snap to corners, middles and edges (S)|Tempel ke sudut, titik tengah, dan tepi (S)
Layers|Lapisan
Layer|Lapisan
Show|Tampil
Lock|Kunci
Findings|Temuan
Trees|Pohon
Buildings|Bangunan
New planting|Tanaman baru
QGIS beds|Bedeng QGIS
Site plan|Denah lokasi
Planting status|Status tanam
Which beds are planted, and how urgent the rest are (G)|Bedeng mana yang sudah ditanam, dan seberapa mendesak sisanya (G)
width, height|lebar, tinggi
length|panjang
depth|kedalaman
radius|jari-jari
inner|dalam
outer, inner|luar, dalam
The hole is cut from the selected shape, or the top one under it.|Lubang dibuat pada bentuk yang dipilih, atau bentuk paling atas di bawahnya.
Click to select. Drag a selected thing to move it. Shift-click for several. Scroll to move the map, pinch or Ctrl/Cmd-scroll to zoom.|Klik untuk memilih. Geser yang terpilih untuk memindahkannya. Shift-klik untuk memilih beberapa. Gulir untuk menggeser peta, cubit atau Ctrl/Cmd-gulir untuk memperbesar.
Click the first corner.|Klik sudut pertama.
Click the second corner.|Klik sudut kedua.
Click how deep it is.|Klik sejauh kedalamannya.
Click the opposite corner, or type width, height. Shift makes a square.|Klik sudut di seberangnya, atau ketik lebar, tinggi. Shift membuat bujur sangkar.
Drag, or click two corners.|Geser, atau klik dua sudut.
Click the edge, or type the radius.|Klik tepinya, atau ketik jari-jarinya.
Drag from the centre.|Geser dari titik tengah.
Click the centre.|Klik titik tengah.
Click the outer edge, or type outer, inner.|Klik tepi luar, atau ketik luar, dalam.
Click the inner edge.|Klik tepi dalam.
Click corners. Click the first one or press Enter to finish. Shift keeps lines straight. Type a length, or length, angle.|Klik sudut-sudutnya. Klik sudut pertama atau tekan Enter untuk selesai. Shift menjaga garis tetap lurus. Ketik panjang, atau panjang, sudut.
Hold and drag to draw.|Tahan dan geser untuk menggambar.
Hold and drag to draw freely, or use Polygon to click corners.|Tahan dan geser untuk menggambar bebas, atau pakai Poligon untuk mengeklik sudut.
Click to place. Keep clicking for more, Esc to stop.|Klik untuk menempatkan. Klik lagi untuk menambah, Esc untuk berhenti.
Click where the row ends, or type its length.|Klik ujung baris, atau ketik panjangnya.
Click where the row starts.|Klik awal baris.
Click inside a planted area to fill it with trees.|Klik di dalam area tanam untuk mengisinya dengan pohon.
Click the second point.|Klik titik kedua.
Click two points to measure between them.|Klik dua titik untuk mengukur jaraknya.
That shape is too small. Zoom in and draw it again.|Bentuk itu terlalu kecil. Perbesar peta dan gambar lagi.
There is no shape here to cut. Draw the hole over a shape.|Tidak ada bentuk di sini. Gambar lubang di atas sebuah bentuk.
That hole could not be cut. Move it slightly and try again.|Lubang itu tidak bisa dibuat. Geser sedikit dan coba lagi.
That would remove the whole shape. Select it and press Delete instead.|Itu akan menghapus seluruh bentuk. Pilih bentuknya lalu tekan Delete.
Hole cut in this bed. Your QGIS file is not changed.|Lubang dibuat di bedeng ini. File QGIS Anda tidak berubah.
These join the made-up example trees. Remove the examples from the To do panel.|Pohon ini bergabung dengan pohon contoh. Hapus contohnya dari panel Tugas.
Click inside a planted area to fill it.|Klik di dalam area tanam untuk mengisinya.
No tree fits at this spacing.|Tidak ada pohon yang muat dengan jarak ini.
Click a starting point on the map first.|Klik titik awal di peta dulu.
Use a size above 0.|Pakai ukuran lebih dari 0.
The inner radius must be smaller than the outer radius.|Jari-jari dalam harus lebih kecil dari jari-jari luar.
That would break the outline, so it was put back.|Itu akan merusak garisnya, jadi dikembalikan.
A shape needs at least three corners.|Bentuk butuh paling sedikit tiga sudut.
Only things you drew can be deleted.|Hanya yang Anda gambar yang bisa dihapus.
Select something you drew first.|Pilih dulu sesuatu yang Anda gambar.
These shapes could not be joined.|Bentuk-bentuk ini tidak bisa digabung.
Search Latin or local name|Cari nama Latin atau lokal
No match|Tidak ada yang cocok
Photo of this finding|Foto temuan ini
Open findings|Temuan terbuka
Report from a phone|Lapor lewat HP
The trees on the map are made-up examples. Open your QGIS tree layer to replace them.|Pohon di peta ini hanya contoh. Buka lapisan pohon QGIS Anda untuk menggantinya.
Remove example trees|Hapus pohon contoh
No findings with these priorities.|Tidak ada temuan dengan prioritas ini.
Nothing open.|Tidak ada yang terbuka.
No arrivals reported today.|Belum ada yang tercatat datang hari ini.
Other work today|Pekerjaan lain hari ini
Nothing reported yet.|Belum ada laporan.
Click a bed, tree, building or any spot on the map.|Klik bedeng, pohon, bangunan, atau titik mana pun di peta.
Duplicate|Gandakan
Delete|Hapus
Join into one|Gabungkan jadi satu
The file had no known species for this tree.|File tidak memuat jenis yang dikenal untuk pohon ini.
Species|Jenis
Height in metres|Tinggi dalam meter
Crown width in metres|Lebar tajuk dalam meter
Crown width was measured.|Lebar tajuk hasil pengukuran.
Crown width is estimated from height. Type a value if you measured it.|Lebar tajuk diperkirakan dari tinggi. Ketik angkanya jika sudah diukur.
Another building already uses this identifier.|Bangunan lain sudah memakai kode ini.
Name|Nama
Your identifier|Kode Anda
Description|Keterangan
In QGIS:|Di QGIS:
This spot|Titik ini
Outside the mapped site.|Di luar lokasi yang dipetakan.
The light suits this plant.|Cahayanya cocok untuk tanaman ini.
Plants that suit this light|Tanaman yang cocok dengan cahaya ini
To change the outline, choose Edit shape above the map. Your QGIS file stays as it is.|Untuk mengubah garisnya, pilih Ubah bentuk di atas peta. File QGIS Anda tetap seperti semula.
Shape|Bentuk
Width in metres|Lebar dalam meter
Depth in metres|Panjang dalam meter
Outer radius|Jari-jari luar
Radius|Jari-jari
Inner radius|Jari-jari dalam
Drag a corner to move it, or a dot to add one. Double-click a corner to remove it. Zoom in if corners are close together.|Geser sudut untuk memindahkannya, atau titik untuk menambah sudut. Klik dua kali untuk menghapus sudut. Perbesar peta jika sudutnya berdekatan.
Rotate 90°|Putar 90°
Mirror left–right|Cerminkan kiri–kanan
Mirror up–down|Cerminkan atas–bawah
Edit corners|Ubah sudut
Choose a tree|Pilih pohon
Look up|Cari tanaman
Light|Cahaya
Flowers|Bunga
Fertiliser|Pupuk
Care|Perawatan
Watch out|Perhatian
Sources|Sumber
No source checked yet. Confirm with your nursery.|Belum ada sumber yang diperiksa. Pastikan ke pembibitan Anda.
From Trefle|Dari Trefle
Trefle knows this species but has no details for it.|Trefle mengenal jenis ini, tetapi tidak punya rinciannya.
Data:|Data:
Accepted name|Nama resmi
Family|Suku
Height in the wild|Tinggi di alam
Flower colour|Warna bunga
Leaves|Daun
Evergreen|Selalu hijau
Drops its leaves|Menggugurkan daun
Growth rate|Kecepatan tumbuh
Fixes nitrogen|Mengikat nitrogen
Toxicity|Racun
Shift-click marks several beds at once.|Shift-klik untuk menandai beberapa bedeng sekaligus.
Kept in this browser.|Disimpan di browser ini.
Not saved. Open the main site with uv run run.py --site to mark beds.|Tidak tersimpan. Buka situs utama dengan uv run run.py --site untuk menandai bedeng.
Saved.|Tersimpan.
Not saved: the local site has stopped.|Tidak tersimpan: situs lokal sudah berhenti.
Open the main site with uv run run.py --site to save to the real map.|Buka situs utama dengan uv run run.py --site untuk menyimpan ke peta asli.
Everything here is already on the real map.|Semua yang ada di sini sudah ada di peta asli.
New zone…|Zona baru…
Name of the new zone|Nama zona baru
Save to the real map|Simpan ke peta asli
Close|Tutup
Zone for all new beds|Zona untuk semua bedeng baru
Set all to…|Ubah semua ke…
changed outlines|garis yang diubah
changed plants|tanaman yang diganti
The old map is kept in data/real/backups.|Peta lama disimpan di data/real/backups.
Nothing is ticked.|Tidak ada yang dicentang.
Saving. This can take half a minute…|Menyimpan. Ini bisa makan waktu setengah menit…
Not saved: the local site has stopped. Your drawings are still here.|Tidak tersimpan: situs lokal sudah berhenti. Gambar Anda masih ada di sini.
This layer isn’t in degrees. Export it from QGIS again with CRS EPSG:4326.|Lapisan ini tidak memakai derajat. Ekspor lagi dari QGIS dengan CRS EPSG:4326.
Unknown tree|Pohon tidak dikenal
This file has no map features.|File ini tidak berisi data peta.
This file has no trees. Export the tree points layer, or open a design saved here.|File ini tidak berisi pohon. Ekspor lapisan titik pohon, atau buka desain yang disimpan dari sini.
None of these trees are on this site.|Tidak satu pun pohon ini ada di lokasi ini.
This isn’t a GeoJSON file.|Ini bukan file GeoJSON.
data/real/design.geojson could not be read.|data/real/design.geojson tidak bisa dibaca.
the local site has stopped. Start it again with uv run run.py --site|situs lokal sudah berhenti. Jalankan lagi dengan uv run run.py --site
January|Januari
February|Februari
March|Maret
April|April
May|Mei
June|Juni
July|Juli
August|Agustus
September|September
October|Oktober
November|November
December|Desember
Critical|Kritis
Necessary|Perlu
Note|Catatan
Not planted: critical|Belum ditanam: kritis
Not planted: necessary|Belum ditanam: perlu
Not planted: note|Belum ditanam: catatan
Planted|Sudah ditanam
Not planted|Belum ditanam
Not marked yet|Belum ditandai
Urgency|Urgensi
These beds have different marks. Choosing one changes them all.|Tanda bedeng-bedeng ini berbeda. Jika Anda memilih satu, semuanya berubah.
Clear the mark|Hapus tanda
Click or tap a bed to mark it.|Klik atau ketuk bedeng untuk menandainya.
Repair|Perbaiki
Clean|Bersihkan
Add plants|Tambah tanaman
Prune|Pangkas
Move|Pindahkan
Found today|Ditemukan hari ini
full sun|matahari penuh
part shade|setengah teduh
shade|teduh
Shrub|Perdu
Ground cover|Penutup tanah
Lawn|Rumput
Conifer|Konifer
Local name|Nama lokal
Latin name, if you know it|Nama Latin, jika tahu
Kind|Jenis
Colour on the map|Warna di peta
Add this plant|Tambah tanaman ini
Fill in at least one name.|Isi paling sedikit satu nama.
Loading|Memuat
My position|Posisi saya
You aren’t registered for this site. Ask the manager to add you.|Anda belum terdaftar di situs ini. Minta manajer menambahkan Anda.
Your account can’t do this.|Akun Anda tidak bisa melakukan ini.
This photo is too large.|Foto ini terlalu besar.
No signal|Tidak ada sinyal
Signed out|Sudah keluar
The server isn’t answering|Server tidak menjawab
Refused|Ditolak
Sign in again|Masuk lagi
Not accepted|Tidak diterima
All sent|Terkirim semua
Server problem|Masalah server
Photo|Foto
Photos|Foto
Report done|Lapor selesai
Change to a finding|Perubahan temuan
Finding|Temuan
Work|Pekerjaan
Team|Tim
Team list|Daftar tim
New plant|Tanaman baru
Record|Catatan
Waiting to be sent|Menunggu dikirim
Try again|Coba lagi
Delete this record? It has not been sent.|Hapus catatan ini? Catatan ini belum terkirim.
Everything on this phone has been sent.|Semua yang ada di HP ini sudah terkirim.
Send now|Kirim sekarang
Sign out|Keluar
Some records haven’t been sent yet. Send them first, then sign out.|Ada catatan yang belum terkirim. Kirim dulu, baru keluar.
No signal. Try again later.|Tidak ada sinyal. Coba lagi nanti.
Some features are waiting for the database update: editing, exact spots on every phone, new plants and the team page.|Beberapa fitur menunggu pembaruan database: mengubah laporan, titik persis di semua HP, tanaman baru, dan halaman tim.
Planting status is waiting for the database update.|Status tanam menunggu pembaruan database.
Not saved: this phone has no space left.|Tidak tersimpan: memori HP ini penuh.
Place not on this map|Tempat tidak ada di peta ini
Add|Tambah
Not sent yet|Belum terkirim
No signal. This is the last list this phone received.|Tidak ada sinyal. Ini daftar terakhir yang diterima HP ini.
Finished in the last 14 days|Selesai dalam 14 hari terakhir
The photo can’t be shown right now.|Foto tidak bisa ditampilkan sekarang.
Add photos|Tambah foto
Edit|Ubah
Show on map|Lihat di peta
Save photos|Simpan foto
Take or choose a photo first.|Ambil atau pilih foto dulu.
Photos added.|Foto ditambahkan.
New photos|Foto baru
Finished|Selesai
Work done|Pekerjaan
No details filled in|Rincian tidak diisi
Closed without a report.|Ditutup tanpa laporan.
Edit report or add photos|Ubah laporan atau tambah foto
Finished in 14 days|Selesai dalam 14 hari
Nothing finished yet.|Belum ada yang selesai.
Note (optional)|Catatan (opsional)
Remove this photo from the report?|Hapus foto ini dari laporan?
12 photos is the most for one report.|Paling banyak 12 foto untuk satu laporan.
That photo could not be read.|Foto itu tidak bisa dibaca.
Take a photo|Ambil foto
Choose photos|Pilih foto
Minutes|Menit
Polybags made from the cuttings|Polybag dari hasil pangkasan
Plants moved|Tanaman yang dipindahkan
Plants taken from the nursery|Tanaman diambil dari pembibitan
Plants bought|Tanaman yang dibeli
Cost of plants bought, in rupiah|Biaya tanaman yang dibeli, dalam rupiah
Save changes|Simpan perubahan
Report changed.|Laporan diubah.
Reported done.|Dilaporkan selesai.
Edit report|Ubah laporan
Photos after (optional)|Foto sesudah (opsional)
Number of people|Jumlah orang
Who worked|Siapa yang bekerja
Search plant or zone|Cari tanaman atau zona
Whole zone|Seluruh zona
Exact spot marked|Titik persis sudah ditandai
No exact spot yet|Belum ada titik persis
Move the spot|Pindahkan titik
Mark the exact spot|Tandai titik persis
Change|Ganti
Choose on the map|Pilih di peta
Plant added.|Tanaman ditambahkan.
This plant is already in the list.|Tanaman ini sudah ada di daftar.
Where|Di mana
Edit work|Ubah pekerjaan
Edit finding|Ubah temuan
Cancel|Batal
What to add|Yang ditambahkan
Open here. Tap one if this work finishes it.|Terbuka di sini. Ketuk salah satu jika pekerjaan ini menyelesaikannya.
What was done|Yang dikerjakan
Litres|Liter
Save work|Simpan pekerjaan
Choose where first.|Pilih tempatnya dulu.
Choose what was done.|Pilih yang dikerjakan.
Work changed.|Pekerjaan diubah.
Work saved.|Pekerjaan tersimpan.
Photos (optional)|Foto (opsional)
Move to|Pindahkan ke
Plant to add (optional)|Tanaman yang ditambahkan (opsional)
What it needs|Yang dibutuhkan
Priority|Prioritas
Save finding|Simpan temuan
Choose what it needs.|Pilih yang dibutuhkan.
Choose where it moves to.|Pilih tujuan pindahnya.
Choose a different place to move to.|Pilih tujuan yang berbeda.
Take at least one photo.|Ambil paling sedikit satu foto.
Finding changed.|Temuan diubah.
Finding saved.|Temuan tersimpan.
Critical means danger to visitors, or a plant close to dying.|Kritis berarti berbahaya bagi pengunjung, atau tanaman hampir mati.
Not here yet|Belum datang
Leaving|Pulang
Back|Datang lagi
Here|Hadir
Add a worker|Tambah pekerja
Everyone is here|Semua hadir
Remove a worker|Hapus pekerja
I’m leaving|Saya pulang
I’m here|Saya hadir
not sent yet|belum terkirim
Work today|Pekerjaan hari ini
Your work today|Pekerjaan Anda hari ini
You can edit this once it is sent.|Ini bisa diubah setelah terkirim.
Edit this in To do, under Finished.|Ubah ini di Tugas, di bagian Selesai.
Report work|Lapor pekerjaan
Fill in a name.|Isi namanya.
You can report for them, or they sign in with the team code and choose their name.|Anda bisa melapor untuk mereka, atau mereka masuk dengan kode tim lalu memilih namanya.
Their past work and days on site are kept.|Catatan kerja dan kehadiran mereka tetap disimpan.
Remove|Hapus
Tap again to move it.|Ketuk lagi untuk memindahkannya.
Tap the exact spot. Pinch to zoom in.|Ketuk titik persisnya. Cubit untuk memperbesar.
Use this spot|Pakai titik ini
Tap inside this bed.|Ketuk di dalam bedeng ini.
Tap a bed or tree.|Ketuk bedeng atau pohon.
Tap a bed.|Ketuk bedeng.
Choose this|Pilih ini
Add a finding here|Tambah temuan di sini
Looking for your position. Allow location if your phone asks.|Mencari posisi Anda. Izinkan lokasi jika HP memintanya.
You seem to be away from the site, or the position isn’t precise yet.|Anda tampaknya jauh dari lokasi, atau posisinya belum tepat.
The report you are filling in will be lost. Change the language?|Laporan yang sedang Anda isi akan hilang. Ganti bahasa?
unknown|tidak diketahui
One outline isn't a closed shape.|Ada garis yang bukan bentuk tertutup.
One shape is more than a kilometre from the site.|Ada bentuk yang lebih dari satu kilometer dari lokasi.
One tree is more than a kilometre from the site.|Ada pohon yang lebih dari satu kilometer dari lokasi.
A bed has a plant that isn't in the list. Choose its plant again.|Ada bedeng dengan tanaman yang tidak ada di daftar. Pilih lagi tanamannya.
A changed bed isn't in the map anymore. Reload the page.|Ada bedeng yang diubah tetapi sudah tidak ada di peta. Muat ulang halaman ini.
A new bed needs a zone.|Bedeng baru butuh zona.
This plant needs a name.|Tanaman ini butuh nama.
These beds could not be marked.|Bedeng-bedeng ini tidak bisa ditandai.
Not saved: the daily run is still busy. Try again in a minute.|Tidak tersimpan: proses harian masih berjalan. Coba lagi sebentar lagi.
Not saved: the shapes could not be read.|Tidak tersimpan: bentuknya tidak bisa dibaca.
Not saved: this site has no reports database. Fill in SUPABASE_URL and SUPABASE_KEY in .env.|Tidak tersimpan: situs ini tidak punya database laporan. Isi SUPABASE_URL dan SUPABASE_KEY di .env.
The reports database can't be reached.|Database laporan tidak bisa dihubungi.
The reports database isn't answering.|Database laporan tidak menjawab.
Saved on this computer. Run phone/database.sql in Supabase, so phones get new plants too.|Tersimpan di komputer ini. Jalankan phone/database.sql di Supabase, supaya HP juga mendapat tanaman baru.
Run phone/database.sql in Supabase first, so planting marks can be kept.|Jalankan phone/database.sql di Supabase dulu, supaya tanda tanam bisa disimpan.
Critical now|Kritis sekarang
open findings|temuan terbuka
All open findings|Semua temuan terbuka
Done in the last 7 days|Selesai dalam 7 hari terakhir
reported jobs|pekerjaan dilaporkan
Stayed fixed|Tetap beres
bed needed nothing else for 14 days|bedeng tidak butuh apa-apa lagi selama 14 hari
Planting progress by zone|Kemajuan tanam per zona
Share of the area that is planted. The zone with the most left to do is on top.|Bagian luas yang sudah ditanam. Zona dengan sisa terbanyak ada di atas.
No bed is marked yet. Turn on Planting status on the map, and click a bed.|Belum ada bedeng yang ditandai. Nyalakan Status tanam di peta, lalu klik sebuah bedeng.
Response by priority|Penanganan per prioritas
Average days from finding a problem to reporting it done|Rata-rata hari dari masalah ditemukan sampai dilaporkan selesai
Found|Ditemukan
Still open|Masih terbuka
Average days|Rata-rata hari
Polybags in the nursery|Polybag di pembibitan
Made from pruning, less those planted out|Hasil pangkasan, dikurangi yang sudah ditanam
No nursery records yet.|Belum ada catatan pembibitan.
Team by day|Tim per hari
People on site, their hours there, and the hours in reports. The last 14 days with records.|Orang di lokasi, jam kehadirannya, dan jam dalam laporan. 14 hari terakhir yang ada catatannya.
Day|Hari
People|Orang
Hours on site|Jam di lokasi
Hours reported|Jam dilaporkan
No records yet.|Belum ada catatan.
Work without a finding|Pekerjaan tanpa temuan
Hours, by kind of work|Jam, per jenis pekerjaan
Labour by zone|Tenaga kerja per zona
Hours per 100 m², all work and watering|Jam per 100 m², semua pekerjaan dan penyiraman
Water by zone|Air per zona
Litres per m²|Liter per m²
Watering that rain had already covered|Penyiraman yang sebenarnya sudah dicukupi hujan
Plants added by zone|Tanaman ditambahkan per zona
Plants added by cover|Tanaman ditambahkan per jenis tutupan
New and replacement plants|Tanaman baru dan pengganti
Cost against budget|Biaya dibanding anggaran
Indonesian rupiah. Labour is hours × one flat wage.|Rupiah. Tenaga kerja adalah jam × satu upah rata.
Zone|Zona
Labour|Tenaga kerja
Total|Total
Budget|Anggaran
Difference|Selisih
Weather data by Open-Meteo.com|Data cuaca dari Open-Meteo.com
Weather is made up because the weather service was not reached.|Data cuaca hanya contoh karena layanan cuaca tidak bisa dihubungi.
shrubs|perdu
flowers|bunga
groundcover|penutup tanah
lawn|rumput
other|lainnya
hours|jam
plants|tanaman
litres per m²|liter per m²
hours per 100 m²|jam per 100 m²
of waterings|penyiraman
Not grown for flowers.|Tidak ditanam untuk bunganya.
In shade, keep nitrogen moderate: 0.2 kg N per 100 m² a month. That is about 12.5 g/m² of NPK 16-16-16. Too much brings disease.|Di tempat teduh, beri nitrogen secukupnya: 0,2 kg N per 100 m² per bulan. Itu sekitar 12,5 g/m² NPK 16-16-16. Terlalu banyak memicu penyakit.
Mow at 5–7 cm in shade. Good in shade and wet soil, moderate in drought.|Potong setinggi 5–7 cm di tempat teduh. Baik di tempat teduh dan tanah basah, sedang saat kering.
Poor under heavy foot traffic.|Tidak tahan sering diinjak.
Light feeding. About 10 g of nitrogen per m² over a growing season is ample.|Pupuk ringan. Sekitar 10 g nitrogen per m² selama satu musim tumbuh sudah cukup.
Needs 6–8 hours of sun for a dense lawn. Raise the mowing height where it is shaded.|Butuh 6–8 jam matahari agar rumputnya rapat. Potong lebih tinggi di bagian yang teduh.
Thins out in shade.|Menipis di tempat teduh.
Small yellow flowers through the warm growing season.|Bunga kuning kecil sepanjang musim tumbuh yang hangat.
Little or none. It is a legume and fixes its own nitrogen.|Sedikit atau tidak perlu. Ini tanaman polong yang mengikat nitrogennya sendiri.
Closes over the ground in about 6 months. Weed often until then. Grow new plants from stem cuttings, so it suits tunas well.|Menutup tanah dalam sekitar 6 bulan. Sampai saat itu, sering cabut gulmanya. Perbanyak dari stek batang, jadi cocok untuk tunas.
Weeds get in while it is young.|Gulma mudah masuk saat masih muda.
Yellow daisy flowers.|Bunga kuning seperti aster.
Your SOP class P-04: NPK 15 g/m² every 3 months.|Kelas SOP Anda P-04: NPK 15 g/m² setiap 3 bulan.
Grows fast and tolerates poor soil. Trim the edges often.|Tumbuh cepat dan tahan tanah miskin hara. Sering rapikan tepinya.
Spreads over paths, drains and lawns.|Merambat ke jalan, saluran air, dan rumput.
Bright pink flowers.|Bunga merah muda cerah.
Your SOP class P-02: NPK 20–30 g per plant every 2–3 months.|Kelas SOP Anda P-02: NPK 20–30 g per tanaman setiap 2–3 bulan.
Grows in semi-shade or full sun. Can reach 3–5 m if it isn't pruned.|Tumbuh di tempat setengah teduh atau matahari penuh. Bisa mencapai 3–5 m jika tidak dipangkas.
Pale blue flowers most of the year in warm places. Best in full sun.|Bunga biru pucat hampir sepanjang tahun di tempat hangat. Terbaik di matahari penuh.
One or two feeds in the growing season keep it flowering.|Satu atau dua kali pupuk di musim tumbuh membuatnya terus berbunga.
Can be cut back at any time, but shearing removes the flowers. Give it room: 90–150 cm apart.|Bisa dipangkas kapan saja, tetapi pemangkasan rata menghilangkan bunganya. Beri ruang: jarak 90–150 cm.
Watch for scale, mites and thrips. Sap can irritate skin, so wear gloves.|Waspadai kutu perisai, tungau, dan trips. Getahnya bisa mengiritasi kulit, jadi pakai sarung tangan.
One main flush, sometimes scattered flowers. Dense shade cuts flowering.|Satu masa berbunga utama, kadang bunga tersebar. Tempat terlalu teduh mengurangi bunga.
Use an acid-forming azalea fertiliser, lightly: about 37–73 g/m² per application, right after flowering.|Pakai pupuk azalea yang mengasamkan tanah, sedikit saja: sekitar 37–73 g/m² sekali pupuk, tepat setelah berbunga.
Likes filtered light and acid soil, pH 4.5–6. Prune straight after flowering, by a third at most.|Suka cahaya tersaring dan tanah asam, pH 4,5–6. Pangkas segera setelah berbunga, paling banyak sepertiganya.
Toxic if eaten. In full sun it gets more lace bugs.|Beracun jika dimakan. Di matahari penuh lebih sering diserang kepik renda.
Large flower heads on older stems. Blue in acid soil, pink in alkaline soil.|Kepala bunga besar di batang yang lebih tua. Biru di tanah asam, merah muda di tanah basa.
Several light feeds of a balanced fertiliser. Too much nitrogen stops flowering.|Beberapa kali pupuk seimbang dalam jumlah sedikit. Terlalu banyak nitrogen menghentikan bunga.
Morning sun with afternoon shade, and moist soil. Prune only just after flowering.|Matahari pagi dengan teduh sore, dan tanah lembap. Pangkas hanya tepat setelah berbunga.
Wilts in hot afternoon sun. Harmful if eaten.|Layu di panas matahari sore. Berbahaya jika dimakan.
Yellow flowers that repeat for 10 weeks or more. Each flower lasts a day.|Bunga kuning yang terus muncul selama 10 minggu atau lebih. Tiap bunga bertahan sehari.
Feed lightly. Lots of leaves and few flowers usually means too much fertiliser.|Pupuk sedikit saja. Daun banyak dan bunga sedikit biasanya berarti pupuknya berlebihan.
Remove dead flowers to keep it blooming. Divide crowded clumps.|Buang bunga layu agar terus berbunga. Pisahkan rumpun yang terlalu padat.
Red tubular flowers.|Bunga merah berbentuk tabung.
Arching stems look best spilling over an edge.|Batangnya yang melengkung paling bagus menjuntai di tepi.
Grown for its leaves.|Ditanam untuk daunnya.
Your SOP class P-03: high-nitrogen NPK 15–20 g per plant every 2 months.|Kelas SOP Anda P-03: NPK tinggi nitrogen 15–20 g per tanaman setiap 2 bulan.
Keep the soil moist. NParks lists the golden form for full sun; other growers use it in semi-shade.|Jaga tanah tetap lembap. NParks mencantumkan jenis keemasannya untuk matahari penuh; pembudidaya lain memakainya di tempat setengah teduh.
Fragrant white flowers, mainly in one season with a few later.|Bunga putih harum, terutama dalam satu musim dengan sedikit bunga susulan.
Acid-forming fertiliser 2–3 times a year, NPK ratio about 3:1:2.|Pupuk yang mengasamkan tanah 2–3 kali setahun, perbandingan NPK sekitar 3:1:2.
Full sun suits cooler highland places. Light shade also works. Prune just after flowering.|Matahari penuh cocok di dataran tinggi yang sejuk. Teduh ringan juga bisa. Pangkas tepat setelah berbunga.
Leaves yellow near concrete, because the soil turns alkaline.|Daun menguning di dekat beton, karena tanahnya menjadi basa.
Flowers freely. Best in full sun.|Rajin berbunga. Terbaik di matahari penuh.
Drought-tolerant once settled. Pinch the tips for a bushier plant.|Tahan kering setelah mapan. Petik pucuknya agar lebih rimbun.
Green berries are poisonous. Remove dead flowers, and avoid it in children's areas.|Buah hijaunya beracun. Buang bunga layu, dan hindari di area anak-anak.
Red flowers on new growth. Fewer and smaller in shade.|Bunga merah di tunas baru. Lebih sedikit dan kecil di tempat teduh.
Cutting back encourages new flowering shoots.|Pemangkasan merangsang tunas bunga baru.
Grown for its red new leaves.|Ditanam untuk daun mudanya yang merah.
Your SOP class P-01: NPK 20 g per plant every 3 months.|Kelas SOP Anda P-01: NPK 20 g per tanaman setiap 3 bulan.
Trim every 3–4 weeks in the wet season for fresh red shoots.|Rapikan setiap 3–4 minggu di musim hujan untuk tunas merah segar.
Turns plain green if it isn't trimmed.|Menjadi hijau biasa jika tidak dirapikan.
Violet-blue spikes over a long season.|Tandan biru keunguan sepanjang musim yang panjang.
Remove faded spikes to keep it flowering. Grows to about 1.2 m.|Buang tandan yang layu agar terus berbunga. Tumbuh sampai sekitar 1,2 m.
Check the label: this entry assumes the hybrid 'Indigo Spires'.|Periksa labelnya: catatan ini menganggap hibrida 'Indigo Spires'.
Purple flowers over a long season.|Bunga ungu sepanjang musim yang panjang.
Needs 6–8 hours of sun. Trim up to a quarter of the stem to bring new flowers.|Butuh 6–8 jam matahari. Pangkas sampai seperempat batang untuk memunculkan bunga baru.
Low light brings powdery mildew. 'Verbena purple' is a trade name, so confirm the species.|Kurang cahaya memicu embun tepung. 'Verbena purple' adalah nama dagang, jadi pastikan jenisnya.
Never cut the top shoot. The tree can't regrow its shape.|Jangan pernah memotong pucuk utamanya. Bentuk pohon tidak bisa pulih.
Yellow trumpet flowers.|Bunga kuning berbentuk terompet.
Pink to purple flowers on new growth.|Bunga merah muda sampai ungu di tunas baru.
Purple flowers.|Bunga ungu.
Coloured bark scars easily. Don't nail or tie anything to it.|Kulit batangnya yang berwarna mudah tergores. Jangan dipaku atau diikat apa pun.
Grown for golden leaves.|Ditanam untuk daunnya yang keemasan.
Loses its gold colour in shade.|Warna emasnya hilang di tempat teduh.
Yellow flowers.|Bunga kuning.
Purple-pink flowers.|Bunga merah muda keunguan.
Very fragrant flowers.|Bunga sangat harum.
Strong roots can lift paving and break drains.|Akarnya kuat, bisa mengangkat perkerasan dan merusak saluran air.
Red flowers.|Bunga merah.
Brittle wood. Check long branches before the rainy season.|Kayunya rapuh. Periksa dahan panjang sebelum musim hujan.
Large white fragrant flowers.|Bunga putih besar yang harum.
Pink flowers.|Bunga merah muda.
Very wide crown and shallow roots. Keep it away from paving and buildings.|Tajuk sangat lebar dan akar dangkal. Jauhkan dari perkerasan dan bangunan.`.trim().split('\n').map((l) => l.split('|')));
const DAYS_ID = { Mon: 'Sen', Tue: 'Sel', Wed: 'Rab', Thu: 'Kam', Fri: 'Jum', Sat: 'Sab', Sun: 'Min' }, MONTHS_ID = { May: 'Mei', Aug: 'Agu', Oct: 'Okt', Dec: 'Des' }, MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
const idDate = (s) => s.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/, (d) => DAYS_ID[d]).replace(/\b(May|Aug|Oct|Dec)\b/g, (d) => MONTHS_ID[d]), idNumber = (s) => s.replace(/[.,]/g, (c) => c === '.' ? ',' : '.');
// Texts with a number or a name in them.
const SHAPED_TEXTS = [
  [/^To (.+?)(,?)$/, (a, c) => `Ke ${a}${c}`], [/^Also called (.+)$/, (a) => `Disebut juga ${a}`], [/^Show (.+)$/, (a) => `Tampilkan ${tr(a)}`], [/^Lock (.+)$/, (a) => `Kunci ${tr(a)}`], [/^Colour (\d+)$/, (a) => `Warna ${a}`], [/^(.+) \(([A-Z])\)$/, (a, k) => WORDS[a] && `${WORDS[a]} (${k})`],
  [/^Found (.+), open (\d+) days?$/, (a, n) => `Ditemukan ${idDate(a)}, terbuka ${n} hari`], [/^(Critical|Necessary|Note) (\d+)$/, (a, n) => `${tr(a)} ${n}`], [/^(\d+) beds?$/, (n) => `${n} bedeng`], [/^(\d+) (?:person|people)$/, (n) => `${n} orang`], [/^(\d+) min$/, (n) => `${n} menit`], [/^(\d+) m away$/, (n) => `${n} m dari sini`],
  [/^(\d\d\.\d\d), (\d+) (?:person|people)(?:, (\d+) min)?$/, (t, n, k) => `${t}, ${n} orang${k ? `, ${k} menit` : ''}`], [/^On site now: (\d+)$/, (n) => `Di lokasi sekarang: ${n}`], [/^On site since (.+)$/, (t) => `Di lokasi sejak ${t}`], [/^(\d\d\.\d\d) to (\d\d\.\d\d)$/, (a, b) => `${a} sampai ${b}`], [/^since (.+)$/, (t) => `sejak ${t}`],
  [/^(.+) must be from (.+) to (.+?)( m)?\.$/, (a, x, y, u) => `${tr(a)} harus antara ${x} dan ${y}${u || ''}.`], [/^(\d+) selected$/, (n) => `${n} terpilih`], [/^about (.+) plants at (.+) cm apart$/, (n, c) => `sekitar ${n} tanaman dengan jarak ${c} cm`], [/^Select all (\d+) beds in (.+)$/, (n, z) => `Pilih semua ${n} bedeng di ${z}`], [/^Floor area (.+)$/, (a) => `Luas lantai ${a}`],
  [/^(.+) hours of direct sun a day in (.+): (.+)\.$/, (v, b, l) => `${v} jam sinar matahari langsung sehari di bulan ${b}: ${tr(l)}.`], [/^At least (.+) hours of direct sun a day$/, (v) => `Paling sedikit ${v} jam sinar matahari langsung sehari`], [/^(.+) hours of direct sun a day$/, (v) => `${v} jam sinar matahari langsung sehari`],
  [/^Too shady\. It needs at least (.+) hours\.$/, (v) => `Terlalu teduh. Butuh paling sedikit ${v} jam.`], [/^Too sunny\. It prefers (.+) hours or less\.$/, (v) => `Terlalu terik. Lebih suka ${v} jam atau kurang.`], [/^(.+) \(sun too low\)$/, (t) => `${t} (matahari terlalu rendah)`],
  [/^Radius (.+)$/, (a) => `Jari-jari ${a}`], [/^Outer (.+)$/, (a) => `Luar ${a}`], [/^inner (.+)$/, (a) => `dalam ${a}`], [/^(\d+) trees, (.+) m apart$/, (n, s) => `${n} pohon, jarak ${s} m`], [/^(\d+) trees added\.$/, (n) => `${n} pohon ditambahkan.`], [/^That would add (\d+) trees\. Use a wider spacing\.$/, (n) => `Itu akan menambah ${n} pohon. Pakai jarak yang lebih lebar.`],
  [/^(.+) is added, but it isn't a (.+)\.$/, (a, k) => `${a} ditambahkan, tetapi bukan ${k === 'tree' ? 'pohon' : 'tanaman'}.`], [/^Deleted\. Use Undo to bring (?:it|them) back\.$/, () => 'Dihapus. Pakai Urungkan untuk mengembalikannya.'], [/^(\d+) beds marked\.$/, (n) => `${n} bedeng ditandai.`], [/^(.+) is added\. Phones have it too\.$/, (a) => `${a} ditambahkan. HP juga mendapatkannya.`], [/^(.+) is added\.$/, (a) => `${a} ditambahkan.`],
  [/^Save (.+)$/, (a) => `Simpan ${a}`], [/^Zone of (.+)$/, (a) => `Zona ${a}`], [/^Lies on top of (.+), so that ground would count twice\.$/, (a) => `Menumpuk di atas ${a}, jadi tanah itu akan terhitung dua kali.`], [/^(\d+) new beds?\. The zone is a guess from the nearest bed, so check it\.$/, (n) => `${n} bedeng baru. Zonanya ditebak dari bedeng terdekat, jadi periksa dulu.`],
  [/^(\d+) changed outlines?$/, (n) => `${n} garis diubah`], [/^(\d+) changed plants?$/, (n) => `${n} tanaman diganti`], [/^(\d+) new, (\d+) moved or changed, (\d+) removed$/, (a, b, c) => `${a} baru, ${b} dipindah atau diubah, ${c} dihapus`],
  [/^Saved: (.+?)\. Publish to update the phones\.(.*)$/, (a, b) => 'Tersimpan: ' + a.split(', ').map((x) => x.replace(/^(\d+) beds? added$/, '$1 bedeng ditambahkan').replace(/^(\d+) beds? changed$/, '$1 bedeng diubah').replace('trees', 'pohon').replace('buildings', 'bangunan')).join(', ') + '. Terbitkan untuk memperbarui HP.' + tr(b)],
  [/^(Design opened\. )?Loaded (\d+) trees\.(?: (\d+) skipped: no position on this site\.)?(?: (\d+) have no height, so 4 m is used\.)?(?: (\d+) have no known species, so a round crown is assumed\.)?$/, (d, n, p, t, s) => `${d ? 'Desain dibuka. ' : ''}${n} pohon dimuat.${p ? ` ${p} dilewati: posisinya di luar lokasi.` : ''}${t ? ` ${t} tanpa tinggi, jadi dipakai 4 m.` : ''}${s ? ` ${s} tanpa jenis yang dikenal, jadi dianggap bertajuk bulat.` : ''}`], [/^Design opened\.$/, () => 'Desain dibuka.'],
  [/^Findings from phones, updated (.+)$/, (t) => `Temuan dari HP, diperbarui ${t}`], [/^Not up to date: (.+)$/, (t) => `Belum terbaru: ${tr(t)}`], [/^Showing the last daily run: (.+)$/, (t) => `Menampilkan proses harian terakhir: ${tr(t)}`], [/^Not saved\. (.+)$/, (t) => `Tidak tersimpan. ${tr(t)}`], [/^Made-up data: (.+)\.$/, (t) => `Data contoh: ${t.replace('field records', 'catatan lapangan').replace('weather', 'cuaca').replace(' and ', ' dan ')}.`],
  [/^(\d+) waiting( for signal)?$/, (n, s) => `${n} menunggu${s ? ' sinyal' : ''}`], [/^Signed in as (.+)$/, (a) => `Masuk sebagai ${a}`], [/^Done (.+)$/, (d) => `Selesai ${d}`], [/^(.+) plants or polybags$/, (n) => `${n} tanaman atau polybag`], [/^By (.+)$/, (a) => `Oleh ${tr(a)}`], [/^Remove photo (\d+)$/, (n) => `Hapus foto ${n}`],
  [/^(.+): search plant or zone$/, (a) => `${tr(a)}: cari tanaman atau zona`], [/^(\d+) more\. Type more, or choose on the map\.$/, (n) => `${n} lagi. Ketik lebih banyak, atau pilih di peta.`], [/^Your position is used as the spot, give or take (\d+) m$/, (n) => `Posisi Anda dipakai sebagai titiknya, kurang lebih ${n} m`], [/^Add “(.+)” as a new plant$/, (a) => `Tambah “${a}” sebagai tanaman baru`],
  [/^Mark (\d+) workers as here now\?$/, (n) => `Tandai ${n} pekerja hadir sekarang?`], [/^Remove (.+) from the team\?$/, (a) => `Hapus ${a} dari tim?`], [/^Choose all of (.+)$/, (a) => `Pilih seluruh ${a}`],
  [/^on (\d+) of (\d+) beds$/, (a, b) => `di ${a} dari ${b} bedeng`], [/^Records from (.+) to (.+)$/, (a, b) => `Catatan dari ${idDate(a)} sampai ${idDate(b)}`], [/^(.+) of (\d+) waterings\. Share by cover, using the 3 days before each one\.(?: (\d+) left out: weather missing\.)?$/, (p, n, k) => `${p} dari ${n} penyiraman. Bagian per jenis tutupan, memakai 3 hari sebelum tiap penyiraman.${k ? ` ${k} tidak dihitung: data cuaca kosong.` : ''}`],
  [/^Polybag stock over time, now (.+)$/, (n) => `Stok polybag dari waktu ke waktu, sekarang ${n}`], [/^(.+: [\d.,]+) polybags$/, (a) => `${idDate(a)} polybag`], [/^([\d.,]+) (left|over)$/, (n, k) => `${k === 'left' ? 'sisa' : 'lebih'} ${idNumber(n)}`], [/^(.+), (not planted: critical|not planted: necessary|not planted: note|planted|not marked yet): ([\d.,]+) m²$/, (z, s, n) => `${z}, ${tr(s[0].toUpperCase() + s.slice(1)).toLowerCase()}: ${idNumber(n)} m²`],
  [/^(.+): ([\d.,]+%?) (hours per 100 m²|litres per m²|hours|plants|of waterings)$/, (a, n, u) => `${WORK_ID[a] || tr(a)}: ${idNumber(n)} ${tr(u)}`], [new RegExp(`^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?(?:\\d\\d )?${MON}(?: \\d{4})?$`), function () { return idDate(this); }],
];
const known = new Map();
function tr(s) {
  if (!ID || typeof s !== 'string' || !/[A-Za-z]/.test(s)) return s; if (known.has(s)) return known.get(s);
  const [, a, core, z] = /^(\s*(?:· )?)([^]*?)((?: ·)?\s*)$/.exec(s); let out = WORDS[core];
  if (out == null && core.endsWith(':') && WORDS[core.slice(0, -1)]) out = WORDS[core.slice(0, -1)] + ':';
  if (out == null) for (const [re, fn] of SHAPED_TEXTS) { const m = re.exec(core); if (m && (out = fn.apply(core, m.slice(1)))) break; }
  if (out == null && core.includes(' · ')) out = core.split(' · ').map(tr).join(' · ');
  if (out == null) { const hole = 'The hole is cut from the selected shape, or the top one under it. '; if (core.startsWith(hole)) out = tr(hole) + tr(core.slice(hole.length)); }
  out = a + (out ?? core) + z; if (known.size > 5000) known.clear(); known.set(s, out); return out;
}
// The parts that are already in the page: buttons, and the Reports tab.
function translatePage(root) {
  if (!ID) return; document.documentElement.lang = 'id'; document.title = tr(document.title);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, (n) => n.parentElement.closest('script,style') ? 2 : 1);
  while (walk.nextNode()) { const n = walk.currentNode, t = n.data, report = n.parentElement.closest('#page-reports'), bar = n.parentElement.closest('.bar'); if (!t.trim()) continue; n.data = report && /^\s*[\d.,]+%?\s*$/.test(t) ? idNumber(t) : bar && WORK_ID[t.trim()] || tr(t); }
  for (const n of root.querySelectorAll('[aria-label],[title],[placeholder],[data-tip]')) for (const k of ['aria-label', 'title', 'placeholder', 'data-tip']) if (n.hasAttribute(k)) n.setAttribute(k, tr(n.getAttribute(k)));
}
translatePage(document.body);
