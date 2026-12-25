# PDF Lock Doctor

**[Aracı aç](https://manil-max.github.io/pdf-lock-doctor/)** · [English](README.md)

PDF'i tarayıcıya bırak, *neden* kilitli olduğunu gör ve kilidini aç. Dosyalar hiçbir yere yüklenmez.

| Ne bulur | Ne yapar |
|---|---|
| Yazdırma, düzenleme ya da kopyalama yasak | Hemen kaldırır, şifre gerekmez |
| Salt okunur form alanları, kilitli yorumlar | Düzenlenebilir hâle getirir |
| Açmak için şifre istiyor | Şifreyle açar ya da unuttuğun şifreyi arar |
| Dijital imza | Yalnız sen kutuyu işaretlersen kaldırır, çünkü kopya artık imzalı belge olmaz |
| Taranmış sayfa, XFA formu, DRM | Sorunu açıklar, dosyayı değiştirmez |

Birden çok dosyayla aynı anda çalışır; istersen PDF'e AES-256 ile şifre de koyar.

## Unutulan şifreyi arama

- **Yaygın şifreler**: bilinen şifreler, 6 haneye kadar sayılar, 1940'tan beri bütün tarihler
- **İpuçları**: hatırladığın isim ve tarihleri insanların yaptığı gibi birleştirir (`Ayse1998`, `ali.34`)
- **Kalıp**: `Ali?d{4}` ya da `[A-F0-9]{6}` gibi
- **Kelime listesi**: her boyutta metin dosyası

Uzun ve rastgele bir şifreyi ne bu araç ne de başkası bulabilir. Hız tablosu ve teknik ayrıntılar [İngilizce README](README.md)'de.

## Kendi bilgisayarında çalıştırma

```
git clone https://github.com/manil-max/pdf-lock-doctor
cd pdf-lock-doctor
node scripts/serve.mjs
```

Sonra http://localhost:8080 adresini aç.

## Kullanım

Kendi dosyaların ya da kilidini açmaya izinli olduğun dosyalar için. [MIT](LICENSE) lisansı.
