# Lingua SaaS – Mimari (Single Source of Truth)

## 1. Genel Bakış
- `api/` – .NET 9 Web API, modüler monolit (dikey dilimler: Controller + Service + DTO + Entity).
- `web/` – React + TypeScript + Vite + Tailwind CSS v4.
- `mobile/` – Flutter (`com.linguasaas`, paket: `lingua_mobile`), iOS + Android.
- Veritabanı: PostgreSQL 16 (`lingua_saas_db`), tek veritabanı.

## 2. Multi-Tenant Kuralları
1. **Tek veritabanı, paylaşımlı şema.** Her kuruma (Tenant) ait tablo `TenantId` (uuid, NOT NULL) içerir.
2. `TenantId` zorunludur; `ITenantEntity` arayüzünü uygulayan her entity için `AppDbContext` içinde **EF Core Global Query Filter** tanımlanır: `e.TenantId == currentTenantId`.
3. `TenantId` JWT claim'inden (`tenant_id`) okunur ve `ITenantContext` ile servislere sağlanır. İstemciden gelen `TenantId` asla güvenilmez.
4. Yeni kayıtlarda `SaveChanges` içinde `TenantId` otomatik atanır; farklı kuruma yazma girişimi reddedilir.
5. **Yalnızca `SuperAdmin` filtreyi aşabilir** (`IgnoreQueryFilters()`); bu yalnızca Tenants modülündeki yönetim servislerinde ve açıkça işaretli yerlerde kullanılır.
6. Arka plan işleri (Hangfire) tenant bağlamını iş parametresi olarak taşır ve çalışmadan önce bağlamı kurar.

## 3. Roller (5 Rol)
| Rol | Kapsam |
|---|---|
| `SuperAdmin` | Platform sahibi. Kurum oluşturma/yönetme, SMS kredisi/ayarları. Tenant filtresini aşabilir. |
| `Director` | Kurum Müdürü. Kurumundaki her şey: kullanıcılar, sınıflar, sohbet denetimi, randevular. |
| `Teacher` | Kendi sınıfları: yoklama, ön çalışma notları, ödev, sınav, oyun ataması, sınıf sohbeti. |
| `Student` | Kendi sınıfı: ön çalışma, ödev, sınav, oyunlar, sınıf sohbeti (kurallar dahilinde). |
| `Parent` | Kendi çocuğu: yoklama bildirimi, sonuçlar, öğretmenle randevu. |

Yetkilendirme `[Authorize(Roles = ...)]` ve policy'lerle yapılır. Veli/öğrenci ilişkisi `ParentStudent` tablosu ile doğrulanır.

## 4. Diller
- Hedef diller (6): `EN, DE, FR, RU, AR, ES`.
- Arayüz metinleri ve oyun içerikleri dil koduyla anahtarlanır.
- **Arapça (AR) RTL kuralı:** RTL yalnızca Arapça metin bileşenlerinde izole uygulanır (`dir="rtl"` web'de, `Directionality` mobilde); tüm sayfa/layout yönü değiştirilmez. Karışık içerik için `bdi`/izole metin kutusu kullanılır.

## 5. Zaman
- Tüm tarih/saat kayıtları **UTC** (`timestamptz`, `DateTime.UtcNow`). Dönüşüm yalnızca istemcide, gösterim sırasında yapılır. `Common/` içinde UTC yardımcısı bulunur.

## 6. API Standartları
- REST, JSON, `/api/v1/...`. Controller ince; iş mantığı Service'te.
- Hatalar: `Result<T>` pattern + global exception middleware; RFC 7807 `ProblemDetails`.
- Kimlik doğrulama: JWT access token (kısa ömürlü) + RefreshToken (rotasyonlu).
- Sayfalama: `?page=&pageSize=`; yanıt `{ items, total, page, pageSize }`.
- Swagger (Swashbuckle) yalnızca Development'ta.

## 7. Modüller (`api/src/Lingua.Api/Modules`)
- **Auth** – JWT, RefreshToken, 5 rol yetkilendirme.
- **Tenants** – SuperAdmin kurum yönetimi, SMS kredi/ayarları.
- **Academic** – Sınıflar, ünite/sayfa bazlı **ön çalışma notları**, **ödevler**.
- **Attendance** – Yoklama; durum değişince **otomatik veli bildirimi** (push/SMS, Hangfire ile).
- **Exams** – Metin + fotoğraflı **hibrit sınav**; her soru **2–5 dinamik şık** (A–E).
- **Games** – 6 dilli, veri odaklı, **sınıf bazlı** kelime/gramer havuzu ve skor motoru (JSONB şema).
- **Communication** – **Müdür denetimli SignalR sınıf sohbeti** (`ClassChatHub`): *duyuru modu* (yalnızca öğretmen/müdür yazar) ve *sessiz saatler* (UTC saklanır); **veli randevu sistemi**.

Ortak: `Common/` (TenantContext, Result, exception middleware, UTC), `Data/` (AppDbContext, Migrations, Seed), `Hubs/`, `Jobs/` (SMS, mail, ödev/randevu hatırlatıcıları).

## 8. Web (`web/src`)
`api/` (axios + token interceptor + SignalR), `components/`, `layouts/` (rol bazlı kabuklar), `store/` (zustand), `features/` (API modülleriyle birebir). Form: react-hook-form + zod.

## 9. Mobil (`mobile/lib`)
`core/` (Dio, secure storage, FCM, RTL/dil), `shells/` (rol bazlı alt menü), `features/` (auth, attendance, curriculum, exams, games/{engine,modes}, chat, appointments). State: Riverpod; routing: go_router.
