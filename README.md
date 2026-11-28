# Film Panosu

Mobil film öneri formu, tür filtreleri ve parola korumalı yönetici paneli. Katılımcı adı, e-posta adresi veya sohbet hesabı istenmez.

## Geliştirme

Node.js 22.13 veya üzeriyle `npm run build` ve `npm test` çalıştırılır. Derleme `dist/server/index.js` dosyasını üretir. D1 veritabanı şeması `drizzle/0000_films.sql` içindedir.

Dağıtım bir Cloudflare Worker, `DB` adlı D1 bağı ve gizli `ADMIN_PASSWORD` değişkeni gerektirir. Yönetim paneli `/admin` yolundadır. Dağıtım adresi değişirse, ReportLab ve Pillow yüklü bir Python ortamında `python scripts/karekod.py https://yeni-adres/ src/karekod.png` komutuyla karekodu güncelleyin ve yeniden derleyin.

## Vercel yayını

Vercel'de **Add New → Project** menüsünden bu GitHub deposunu içe aktarın. Proje ayarları `vercel.json` dosyasından gelir. Depo kökünü kullanıp **Deploy** düğmesine basın.

Vercel, film öneri ekranını ve yönetici arayüzünü sunar. API işlevi mevcut Film Panosu sunucusuna bağlandığı için iki adres de aynı film listesini ve yönetici parolasını kullanır. Vercel'de yeni bir veritabanı veya parola değişkeni gerekmez. Hazır karekod, panonun ilk canlı adresini açar.
