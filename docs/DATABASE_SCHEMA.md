# Lingua SaaS – Veritabanı Şeması (PostgreSQL 16)

Genel kurallar: PK `uuid`; zaman alanları `timestamptz` (UTC); tenant tablolarında `TenantId uuid NOT NULL` + indeks + EF Global Query Filter. Tablo adları snake_case olabilir (EF konvansiyonu ile eşlenir).

## Platform
- **Tenants**: Id, Name, Slug (unique), IsActive, SmsCredit int, SmsSettings jsonb, CreatedAtUtc.
- **Users**: Id, TenantId (SuperAdmin için NULL), Email (unique), PasswordHash, FullName, Phone, Role (`SuperAdmin|Director|Teacher|Student|Parent`), PreferredLang, IsActive, CreatedAtUtc.
- **RefreshTokens**: Id, UserId, TokenHash, ExpiresAtUtc, RevokedAtUtc, ReplacedByTokenId, CreatedAtUtc.
- **ParentStudents**: TenantId, ParentUserId, StudentUserId (PK bileşik).
- **DeviceTokens**: Id, TenantId, UserId, FcmToken, Platform, CreatedAtUtc.

## Academic
- **Classes**: Id, TenantId, Name, TargetLang (`EN|DE|FR|RU|AR|ES`), Level, TeacherId, CreatedAtUtc.
- **ClassStudents**: TenantId, ClassId, StudentId.
- **Units**: Id, TenantId, ClassId, Title, OrderNo.
- **UnitPages**: Id, TenantId, UnitId, PageNo, PreStudyNotes (text), Lang.
- **Assignments**: Id, TenantId, ClassId, UnitPageId?, Title, Description, DueAtUtc, CreatedBy.
- **AssignmentSubmissions**: Id, TenantId, AssignmentId, StudentId, Content, SubmittedAtUtc, Grade?.

## Attendance
- **AttendanceSessions**: Id, TenantId, ClassId, LessonAtUtc, TakenBy.
- **AttendanceRecords**: Id, TenantId, SessionId, StudentId, Status (`Present|Absent|Late|Excused`), NotifiedAtUtc?.
- **Notifications**: Id, TenantId, UserId, Type, Channel (`Push|Sms|Mail`), Payload jsonb, SentAtUtc?, Status.

## Exams (hibrit: metin + fotoğraf, 2–5 şık)
- **Exams**: Id, TenantId, ClassId, Title, StartsAtUtc, EndsAtUtc, CreatedBy.
- **ExamQuestions**: Id, TenantId, ExamId, OrderNo, Text, ImageUrl?, Points, CorrectOptionKey (`A..E`).
- **ExamOptions**: Id, TenantId, QuestionId, OptionKey (`A..E`), Text?, ImageUrl?. Kısıt: soru başına **2–5** şık (servis + CHECK tetikleyici), `(QuestionId, OptionKey)` unique.
- **ExamAttempts**: Id, TenantId, ExamId, StudentId, StartedAtUtc, SubmittedAtUtc?, Score?.
- **ExamAnswers**: AttemptId, QuestionId, SelectedOptionKey.

## Games (6 dilli JSONB)
- **GameItems**: Id, TenantId, Kind (`Word|Grammar`), Level, Tags text[], Content jsonb.
- **GameSets**: Id, TenantId, ClassId, Title, Mode (`Flashcards|MatchBlitz|SentenceBuilder|Cloze|Listening`), ItemIds uuid[], DueAtUtc?.
- **GameScores**: Id, TenantId, GameSetId, StudentId, Score, DurationMs, PlayedAtUtc.
- **SrsStates**: TenantId, StudentId, GameItemId, EaseFactor, IntervalDays, DueAtUtc (SRS tekrar).

### `GameItems.Content` JSONB şeması
Altı dilin tamamı opsiyonel anahtardır; en az hedef dil dolu olmalıdır. `AR` için `dir: "rtl"` yalnızca o metin bileşeninde uygulanır.
```json
{
  "concept": "apple",
  "translations": {
    "EN": { "text": "apple", "audioUrl": null, "example": "I eat an apple." },
    "DE": { "text": "der Apfel", "audioUrl": null, "example": "Ich esse einen Apfel." },
    "FR": { "text": "la pomme", "audioUrl": null, "example": "Je mange une pomme." },
    "RU": { "text": "яблоко", "audioUrl": null, "example": "Я ем яблоко." },
    "AR": { "text": "تفاحة", "audioUrl": null, "example": "أنا آكل تفاحة." },
    "ES": { "text": "la manzana", "audioUrl": null, "example": "Como una manzana." }
  },
  "imageUrl": null,
  "grammar": {
    "sentence": "I ___ an apple.",
    "answers": ["eat"],
    "distractors": ["eats", "ate"],
    "tokens": ["I", "eat", "an", "apple"]
  }
}
```
GIN indeks: `CREATE INDEX ON "GameItems" USING gin ("Content");`

## Communication
- **ChatRooms**: Id, TenantId, ClassId (unique), AnnouncementMode bool, QuietHours jsonb (`{"startUtc":"18:00","endUtc":"05:00"}`), IsLocked.
- **ChatMessages**: Id, TenantId, RoomId, SenderId, Body, CreatedAtUtc, DeletedByUserId?, DeletedAtUtc? (müdür denetimi).
- **Appointments**: Id, TenantId, ParentId, TeacherId, StudentId, StartsAtUtc, EndsAtUtc, Status (`Requested|Approved|Rejected|Cancelled|Done`), Note, ReminderSentAtUtc?.
- **TeacherAvailability**: Id, TenantId, TeacherId, DayOfWeek, StartUtc, EndUtc.

## Hangfire
`Hangfire.PostgreSql` kendi şemasını (`hangfire`) oluşturur; tenant filtresi uygulanmaz.
