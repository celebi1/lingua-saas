// Matches api/src/Lingua.Api DTOs (camelCase JSON, JsonStringEnumConverter enabled).

export type Role = 'SuperAdmin' | 'Director' | 'Teacher' | 'Student' | 'Parent';
export type TargetLang = 'EN' | 'DE' | 'FR' | 'RU' | 'AR' | 'ES';
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';
export type QuestionMode = 'Text' | 'Photo';
export type GameMode =
  | 'Flashcards' | 'MatchBlitz' | 'SentenceBuilder' | 'Cloze' | 'Listening'
  | 'Runner3D' | 'Meteor3D' | 'BossBattle2D' | 'BubbleRush2D'
  | 'Tower3D' | 'SentenceBridge2D' | 'SpellingBlitz2D' | 'MemoryFlip2D';
export type ArcadeGameType =
  | 'Runner3D' | 'Meteor3D' | 'BossBattle2D' | 'BubbleRush2D'
  | 'Tower3D' | 'SentenceBridge2D' | 'SpellingBlitz2D' | 'MemoryFlip2D';
export type GameDifficulty = 'Easy' | 'Normal' | 'Hard';
export type GrammarKind = 'Cloze' | 'SentenceBuilder';
export type GameItemKind = 'Vocabulary' | 'Grammar';
export type AppointmentStatus = 'Requested' | 'Approved' | 'Rejected' | 'Cancelled';

export const TARGET_LANGS: { code: TargetLang; label: string; isRtl?: boolean }[] = [
  { code: 'EN', label: 'İngilizce' },
  { code: 'DE', label: 'Almanca' },
  { code: 'FR', label: 'Fransızca' },
  { code: 'RU', label: 'Rusça' },
  { code: 'AR', label: 'Arapça', isRtl: true },
  { code: 'ES', label: 'İspanyolca' },
];

export const GAME_MODES: { value: GameMode; label: string; desc: string }[] = [
  { value: 'Flashcards', label: 'Kartlar (SRS)', desc: 'Aralıklı tekrar ile kelime kartları' },
  { value: 'MatchBlitz', label: 'Eşleştirme', desc: 'Doğru Türkçe anlamı hızlıca seç' },
  { value: 'SentenceBuilder', label: 'Cümle Kurma', desc: 'Bloklara dokunarak cümle oluştur' },
  { value: 'Cloze', label: 'Boşluk Doldurma', desc: 'Cümledeki eksik kelimeyi seç' },
  { value: 'Listening', label: 'Dinleme', desc: 'Dinle ve doğru kelimeyi işaretle' },
  { value: 'Runner3D', label: '3D Kelime Koşucusu', desc: '3 şeritli neon pistte doğru kapıdan geç' },
  { value: 'Meteor3D', label: '3D Meteor Savunması', desc: 'Yaklaşan asteroidleri lazerle yok et' },
  { value: 'BossBattle2D', label: 'Ünite Boss Savaşı', desc: 'Doğru cevaplarla ünite canavarını yen' },
  { value: 'BubbleRush2D', label: 'Balon Patlatma', desc: 'Eşleşen kelime baloncuklarını patlat' },
  { value: 'Tower3D', label: '3D Kelime Kulesi', desc: 'Doğru cevaplarla neon kuleyi yükselt' },
  { value: 'SentenceBridge2D', label: 'Cümle Köprüsü', desc: 'Eksik kelimeleri seçip köprüyü tamamla' },
  { value: 'SpellingBlitz2D', label: 'Harf Fırtınası', desc: 'Harf bloklarıyla yabancı kelimeyi yaz' },
  { value: 'MemoryFlip2D', label: 'Hafıza Kartları', desc: 'Kelime–anlam çiftlerini süreye karşı eşle' },
];

export const ARCADE_GAMES: { value: ArcadeGameType; label: string; badge: '3D' | '2D'; desc: string; gradient: string }[] = [
  { value: 'Runner3D', label: '3D Kelime Koşucusu', badge: '3D', desc: '3 şeritli neon pistte hızlanarak doğru anlam kapısından geç!', gradient: 'from-fuchsia-600 via-purple-600 to-indigo-700' },
  { value: 'Meteor3D', label: '3D Meteor Savunması', badge: '3D', desc: 'Uzaydan yaklaşan asteroidleri doğru anlamı seçip lazerle vur!', gradient: 'from-sky-600 via-blue-700 to-slate-900' },
  { value: 'Tower3D', label: '3D Kelime Kulesi', badge: '3D', desc: 'Doğru cevaplarla 3D neon blokları kuleye yerleştir, göğe yüksel!', gradient: 'from-violet-600 via-indigo-600 to-cyan-600' },
  { value: 'BossBattle2D', label: 'Ünite Boss Savaşı', badge: '2D', desc: 'Hızlı cevap kombolarıyla 100 HP ünite canavarını alt et!', gradient: 'from-rose-600 via-orange-600 to-amber-600' },
  { value: 'BubbleRush2D', label: 'Balon Patlatma', badge: '2D', desc: 'Seken renkli baloncuklarda eşleşen kelime çiftlerini patlat!', gradient: 'from-emerald-500 via-teal-600 to-cyan-700' },
  { value: 'SentenceBridge2D', label: 'Cümle Köprüsü', badge: '2D', desc: 'Köprüdeki eksik kelimeleri doğru sırayla koyup karşıya geç!', gradient: 'from-amber-500 via-orange-500 to-rose-600' },
  { value: 'SpellingBlitz2D', label: 'Harf Fırtınası', badge: '2D', desc: 'Karışık harf bloklarına tıkla veya klavyeyle kelimeyi kur!', gradient: 'from-pink-600 via-fuchsia-600 to-purple-700' },
  { value: 'MemoryFlip2D', label: 'Hafıza Kartları', badge: '2D', desc: 'Kartları çevir, kelime–anlam çiftlerini hamle bonusuyla eşle!', gradient: 'from-teal-500 via-emerald-600 to-green-700' },
];

export const ROLE_LABELS: Record<Role, string> = {
  SuperAdmin: 'Süper Admin',
  Director: 'Kurum Müdürü',
  Teacher: 'Öğretmen',
  Student: 'Öğrenci',
  Parent: 'Veli',
};

// ---- Auth & Users ----
export interface UserDto {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  email: string;
  fullName: string;
  phone: string | null;
  phoneNumber?: string | null;
  role: Role;
  preferredLang: string;
  isActive: boolean;
  smsOptIn?: boolean;
  emailOptIn?: boolean;
  pushOptIn?: boolean;
  smsConsentUpdatedAtUtc?: string | null;
  mustChangePassword?: boolean;
}

export interface AuthResponseDto {
  accessToken: string;
  refreshToken: string;
  expiresAtUtc: string;
  user: UserDto;
  mustChangePassword?: boolean;
}

export interface ChildDto {
  id: string;
  fullName: string;
  email: string;
}

// ---- Tenants ----
export interface TenantDto {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  smsCredit: number;
  smsSettingsJson: string | null;
  createdAtUtc: string;
  userCount: number;
  classCount: number;
  studentCount: number;
  teacherCount: number;
  logoUrl: string | null;
  primaryColorHex: string;
  planName: string;
  maxStudents: number;
  maxTeachers: number;
  monthlySmsQuota: number;
  usedSmsThisMonth: number;
  subscriptionEndsAtUtc: string | null;
  weeklyDigestEnabled?: boolean;
}

export interface BrandingDto {
  tenantId: string | null;
  name: string;
  logoUrl: string | null;
  primaryColorHex: string;
  planName: string;
  maxStudents: number;
  maxTeachers: number;
  monthlySmsQuota: number;
  usedSmsThisMonth: number;
  subscriptionEndsAtUtc: string | null;
  weeklyDigestEnabled?: boolean;
}

// ---- Academic ----
export interface LanguageDto { id: string; code: TargetLang; name: string; }
export interface LevelDto { id: string; languageId: string; name: string; orderNo: number; }
export interface UnitDto { id: string; levelId: string; title: string; orderNo: number; }

export interface LessonPageDto {
  id: string;
  unitId: string;
  pageNo: number;
  title: string;
  contentMarkdown: string;
  exampleSentences: string[];
  attachmentUrls: string[];
  audioUrl: string | null;
  isPreClassRequired: boolean;
  isCompletedByMe: boolean | null;
}

export interface LessonPageRequest {
  pageNo: number;
  title: string;
  contentMarkdown: string;
  exampleSentences?: string[];
  attachmentUrls?: string[];
  audioUrl?: string | null;
  isPreClassRequired: boolean;
}

export interface StudentReadinessDto {
  studentId: string;
  fullName: string;
  requiredPages: number;
  completedPages: number;
  isReady: boolean;
  missingPageIds: string[];
}

export interface ClassReadinessDto {
  classId: string;
  unitId: string | null;
  requiredPages: number;
  readyStudents: number;
  totalStudents: number;
  students: StudentReadinessDto[];
}

export interface ClassDto {
  id: string;
  name: string;
  languageId: string;
  levelId: string | null;
  teacherId: string;
}

export interface ClassStudentDto {
  id: string;
  fullName: string;
  email: string;
}

export type EnrollmentStatus = 'Active' | 'Removed' | 'Transferred';

export interface ClassStudentHistoryDto {
  enrollmentId: string;
  studentId: string;
  fullName: string;
  email: string;
  status: EnrollmentStatus;
  enrolledAtUtc: string;
  leftAtUtc: string | null;
  transferredToClassId: string | null;
  transferredToClassName: string | null;
  transferReason: string | null;
}

export interface SubmissionDto {
  id: string;
  homeworkId: string;
  studentId: string;
  studentName: string | null;
  content: string;
  attachmentUrl: string | null;
  submittedAtUtc: string;
  isLate: boolean;
  score: number | null;
  feedback: string | null;
  gradedAtUtc: string | null;
}

export interface HomeworkDto {
  id: string;
  classId: string;
  title: string;
  description: string;
  unitId: string | null;
  lessonPageId: string | null;
  dueAtUtc: string;
  maxScore: number;
  mySubmission: SubmissionDto | null;
}

// ---- Attendance ----
export interface AttendanceRecordDto {
  id: string;
  studentId: string;
  studentName: string;
  status: AttendanceStatus;
  note: string | null;
  notifiedAtUtc: string | null;
}

export interface AttendanceSessionDto {
  id: string;
  classId: string;
  lessonAtUtc: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  records: AttendanceRecordDto[];
}

export interface StudentAttendanceItemDto {
  sessionId: string;
  classId: string;
  className: string;
  lessonAtUtc: string;
  status: AttendanceStatus;
  note: string | null;
}

export interface StudentAttendanceDto {
  studentId: string;
  studentName: string;
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendancePercent: number;
  items: StudentAttendanceItemDto[];
}

export interface ClassAttendanceSummaryDto {
  classId: string;
  className: string;
  sessions: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendancePercent: number;
}

// ---- Exams ----
export interface OptionDto { key: string; text: string | null; }
export interface QuestionDto {
  id: string;
  orderNo: number;
  mode: QuestionMode;
  text: string | null;
  imageUrl: string | null;
  optionCount: number;
  options: OptionDto[];
  unitId: string | null;
  topicTag: string | null;
  points: number;
  correctOptionKey: string | null;
}

export interface ExamDto {
  id: string;
  classId: string;
  title: string;
  startsAtUtc: string | null;
  endsAtUtc: string | null;
  isPublished: boolean;
  questions: QuestionDto[];
}

export interface ExamSummaryDto {
  id: string;
  title: string;
  startsAtUtc: string | null;
  endsAtUtc: string | null;
  isPublished: boolean;
  questionCount: number;
}

export interface StudentExamSummaryDto {
  examId: string;
  classId: string;
  className: string;
  title: string;
  startsAtUtc: string | null;
  endsAtUtc: string | null;
  isSubmitted: boolean;
  submittedAtUtc: string | null;
  score: number | null;
  maxScore: number | null;
  percent: number | null;
}

export interface ClassExamReportDto {
  classId: string;
  className: string;
  examCount: number;
  publishedCount: number;
  attemptCount: number;
  averagePercent: number;
}

export interface UnitAnalyticsDto {
  unitId: string | null;
  unitTitle: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  successPercent: number;
}

export interface TopicAnalyticsDto {
  topic: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  successPercent: number;
}

export interface QuestionResultDto {
  questionId: string;
  orderNo: number;
  unitId: string | null;
  selectedOptionKey: string | null;
  correctOptionKey: string;
  isCorrect: boolean;
}

export interface ExamAnalyticsDto {
  examId: string;
  examTitle: string;
  studentId: string;
  submittedAtUtc: string;
  score: number;
  maxScore: number;
  percent: number;
  totalQuestions: number;
  correct: number;
  wrong: number;
  unanswered: number;
  units: UnitAnalyticsDto[];
  topics: TopicAnalyticsDto[];
  questions: QuestionResultDto[];
}

// ---- Games ----
export interface VocabularyDto {
  id: string;
  tenantId: string | null;
  classId: string | null;
  wordSetId: string | null;
  language: TargetLang;
  level: string;
  unitNo: number;
  word: string;
  meaningTr: string;
  exampleSentence: string;
  grammarTag: string | null;
  isRtl: boolean;
  audioUrl: string | null;
}

export interface GrammarPayload {
  tokens: string[];
  blankIndex: number | null;
  options: string[];
  correctAnswer: string;
  explanation: string | null;
  translationTr: string | null;
}

export interface GrammarDto {
  id: string;
  tenantId: string | null;
  classId: string | null;
  language: TargetLang;
  level: string;
  unitNo: number;
  kind: GrammarKind;
  payload: GrammarPayload;
  isRtl: boolean;
}

export interface GameQuestionDto {
  orderNo: number;
  itemId: string;
  kind: GameItemKind;
  isRtl: boolean;
  prompt: string | null;
  back: string | null;
  hint: string | null;
  grammarTag: string | null;
  audioUrl: string | null;
  ttsText: string | null;
  tokens: string[] | null;
  blankIndex: number | null;
  options: string[] | null;
  translationTr: string | null;
}

export interface GameSessionDto {
  sessionId: string;
  mode: GameMode;
  language: TargetLang;
  level: string;
  unitNo: number;
  classId: string | null;
  assignmentId: string | null;
  questions: GameQuestionDto[];
}

export interface ItemResultDto {
  orderNo: number;
  itemId: string;
  isCorrect: boolean;
  yourAnswer: string | null;
  correctAnswer: string;
  explanation: string | null;
}

export interface SessionResultDto {
  sessionId: string;
  mode: GameMode;
  itemCount: number;
  correctCount: number;
  successPercent: number;
  score: number;
  xp: number;
  passed: boolean | null;
  requiredPercent: number | null;
  items: ItemResultDto[];
}

export interface ModeProgressDto { mode: GameMode; bestPercent: number; passed: boolean; attempts: number; bestScore?: number; bestStars?: number; }
export interface StudentProgressDto { studentId: string; fullName: string; modes: ModeProgressDto[]; completed: boolean; }
export interface GameAssignmentDto {
  id: string;
  classId: string;
  title: string;
  language: TargetLang;
  level: string;
  unitNo: number;
  modes: GameMode[];
  minSuccessPercent: number;
  dueAtUtc: string;
  myProgress: StudentProgressDto | null;
  minStars?: number | null;
  targetScore?: number | null;
  wordSetId?: string | null;
}

export interface ArcadeBestDto {
  gameType: ArcadeGameType;
  bestScore: number;
  bestStars: number;
  playCount: number;
}

export interface ArcadeCompleteResultDto {
  sessionId: string;
  gameType: ArcadeGameType;
  score: number;
  xp: number;
  stars: number;
  maxCombo: number;
  bestScore: number;
  bestStars: number;
  passed: boolean | null;
}

export interface CatalogUnitDto { unitNo: number; wordCount: number; }
export interface CatalogLevelDto { level: string; wordCount: number; units: CatalogUnitDto[]; }
export interface CatalogFiltersDto {
  languageCode: TargetLang;
  defaultLanguage: TargetLang | null;
  defaultLevel: string | null;
  levels: CatalogLevelDto[];
}

export interface StudentLanguageProfileDto {
  languageCode: TargetLang;
  currentLevel: string;
  preferredDifficulty: GameDifficulty;
  placementCompletedAtUtc: string | null;
}

export interface PlacementMiniQuestionDto {
  orderNo: number;
  itemId: string;
  level: string;
  word: string;
  isRtl: boolean;
  grammarTag: string | null;
  options: string[];
}

export interface PlacementMiniStartResponse {
  languageCode: TargetLang;
  questions: PlacementMiniQuestionDto[];
}

export interface PlacementMiniResultDto {
  languageCode: TargetLang;
  correctCount: number;
  totalQuestions: number;
  percent: number;
  assignedLevel: string;
  profile: StudentLanguageProfileDto;
}
export interface AssignmentProgressDto {
  assignmentId: string;
  completedStudents: number;
  totalStudents: number;
  students: StudentProgressDto[];
}
export interface StrugglingWordDto {
  itemId: string;
  word: string;
  meaningTr: string;
  attempts: number;
  wrongCount: number;
  wrongPercent: number;
  studentsAffected: number;
}
export interface LeaderboardEntryDto {
  rank: number;
  studentId: string;
  fullName: string;
  xp: number;
  sessions: number;
  isMe: boolean;
}
export interface LeaderboardDto {
  classId: string;
  weekStartUtc: string;
  weekEndUtc: string;
  entries: LeaderboardEntryDto[];
}

// ---- Communication ----
export interface ChatSettingsDto {
  classId: string;
  announcementOnly: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface ChatRoomDto {
  classId: string;
  className: string;
  settings: ChatSettingsDto;
  canWriteNow: boolean;
  lastMessageAtUtc: string | null;
  lastMessagePreview: string | null;
}

export interface ChatMessageDto {
  id: string;
  classId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  body: string;
  sentAtUtc: string;
  isDeleted: boolean;
}

export interface SlotDto {
  id: string;
  ownerId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  slotMinutes: number;
  isBooked: boolean;
}

export interface AppointmentOwnerDto { id: string; fullName: string; role: string; availableSlotCount?: number; }

export interface AppointmentDto {
  id: string;
  slotId: string;
  ownerId: string;
  ownerName: string;
  parentId: string;
  parentName: string;
  studentId: string;
  studentName: string;
  startsAtUtc: string;
  endsAtUtc: string;
  status: AppointmentStatus;
  note: string | null;
  responseNote: string | null;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  relatedId: string | null;
  createdAtUtc: string;
  readAtUtc: string | null;
}

// ---- Finance ----
export type InstallmentStatus = 'Pending' | 'Paid' | 'Overdue' | 'Partial';
export type PaymentMethod = 'Cash' | 'Card' | 'Transfer';

export interface InstallmentDto {
  id: string;
  contractId: string;
  installmentNo: number;
  dueDateUtc: string;
  amount: number;
  paidAmount: number;
  status: InstallmentStatus;
}

export interface ContractDto {
  id: string;
  studentId: string;
  studentName: string;
  classId: string | null;
  className: string | null;
  courseLabel: string;
  totalAmount: number;
  discountAmount: number;
  downPayment: number;
  netAmount: number;
  paidTotal: number;
  remainingTotal: number;
  installmentCount: number;
  firstDueDateUtc: string;
  note: string | null;
  createdAtUtc: string;
  installments: InstallmentDto[];
}

export interface PaymentTransactionDto {
  id: string;
  installmentId: string;
  contractId: string;
  studentId: string;
  studentName: string;
  amount: number;
  method: PaymentMethod;
  receiptNo: string;
  note: string | null;
  collectedByName: string;
  paidAtUtc: string;
}

export interface CashFlowSummaryDto {
  collectedThisMonth: number;
  pendingTotal: number;
  overdueTotal: number;
  totalContracts: number;
  overdueInstallmentCount: number;
  activeStudentContracts: number;
}

// ---- Scheduling ----
export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export type MakeupStatus = 'Scheduled' | 'Completed' | 'Cancelled';

export interface RoomDto { id: string; name: string; capacity: number; }

export interface ScheduleSlotDto {
  id: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  roomId: string;
  roomName: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
}

export interface AbsenceCandidateDto {
  attendanceRecordId: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  lessonAtUtc: string;
  hasMakeup: boolean;
}

export interface MakeupLessonDto {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  roomId: string | null;
  roomName: string | null;
  attendanceRecordId: string | null;
  scheduledAtUtc: string;
  durationMinutes: number;
  topic: string | null;
  note: string | null;
  status: MakeupStatus;
  completedAtUtc: string | null;
}

// ---- CRM & Placement Tests ----
export type LeadStatus = 'New' | 'Contacted' | 'TrialScheduled' | 'Enrolled' | 'Lost';

export interface LevelBand { minScore: number; maxScore: number; levelName: string; }

export interface PlacementQuestionDto {
  id: string;
  orderNo: number;
  text: string;
  options: string[];
  correctIndex: number | null;
  points: number;
}

export interface PlacementTestDto {
  id: string;
  title: string;
  language: TargetLang;
  publicSlug: string;
  durationMinutes: number;
  isActive: boolean;
  levelBands: LevelBand[];
  questions: PlacementQuestionDto[];
  createdAtUtc: string;
}

export interface PublicPlacementTestDto {
  id: string;
  tenantName: string;
  tenantLogoUrl: string | null;
  primaryColorHex: string;
  title: string;
  language: TargetLang;
  publicSlug: string;
  durationMinutes: number;
  questions: PlacementQuestionDto[];
}

export interface PlacementResultDto {
  leadId: string;
  tenantName: string;
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  recommendedLevel: string;
}

export interface LeadDto {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  parentPhone: string | null;
  targetLanguage: TargetLang;
  placementTestId: string | null;
  placementTestTitle: string | null;
  scorePercent: number | null;
  recommendedLevel: string | null;
  status: LeadStatus;
  notes: string | null;
  convertedStudentId: string | null;
  convertedAtUtc: string | null;
  createdAtUtc: string;
}

// ---- Reports & Certificates ----
export interface CertificateDto {
  id: string;
  verificationCode: string;
  studentId: string;
  studentName: string;
  language: TargetLang;
  completedLevel: string;
  completedAtUtc: string;
  note: string | null;
  createdAtUtc: string;
}

export interface VerifyCertificateDto {
  isValid: boolean;
  verificationCode: string;
  tenantName: string | null;
  tenantLogoUrl: string | null;
  primaryColorHex: string;
  studentMaskedName: string | null;
  studentFullName: string | null;
  language: TargetLang | null;
  completedLevel: string | null;
  completedAtUtc: string | null;
}

// ---- AI Import ----
export interface ClozeDraftDto {
  sentence: string;
  correctAnswer: string;
  options: string[];
  explanation?: string | null;
}

export interface VocabularyDraftDto {
  word: string;
  translationTr: string;
  articleOrGender: string | null;
  exampleSentence: string;
  clozeQuestion: ClozeDraftDto | null;
}

export interface VocabularyExtractResponse {
  source: string;
  drafts: VocabularyDraftDto[];
  warnings: string[];
}

export interface CommitVocabularyResult {
  vocabularyCreated: number;
  vocabularySkipped: number;
  grammarCreated: number;
  ttsJobsQueued: number;
}

export interface ExamQuestionDraftDto {
  text: string;
  options: string[];
  correctIndex: number;
  topicTag?: string | null;
  points: number;
}

export interface ExamExtractResponse {
  source: string;
  questions: ExamQuestionDraftDto[];
  warnings: string[];
}

// ---- Compliance (Audit Log & KVKK) ----
export interface AuditLogDto {
  id: string;
  tenantId: string | null;
  userId: string | null;
  userName: string | null;
  userRole: string | null;
  entityName: string;
  entityId: string;
  action: 'Added' | 'Modified' | 'Deleted' | string;
  oldValuesJson: string | null;
  newValuesJson: string | null;
  ipAddress: string | null;
  createdAtUtc: string;
}

export interface MyConsentStatusDto {
  requiredVersion: string;
  kvkkAccepted: boolean;
  marketingAccepted: boolean;
  kvkkAcceptedAtUtc: string | null;
}

export interface UserConsentSummaryDto {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  kvkkAccepted: boolean;
  kvkkVersion: string | null;
  kvkkAcceptedAtUtc: string | null;
  marketingAccepted: boolean;
  isAnonymized: boolean;
}

// ---- Streak & Live Arena ----
export interface StreakDto {
  studentId: string;
  currentStreakDays: number;
  longestStreakDays: number;
  lastActivityDateTr: string | null;
  freezeCount: number;
  completedToday: boolean;
  weeklyXp: number;
  weeklySessions: number;
  weeklyGoal: number;
}

export type LiveArenaStatus = 'Lobby' | 'Running' | 'Finished';

export interface ArenaParticipantDto {
  studentId: string;
  displayName: string;
  totalScore: number;
  correctCount: number;
  streak: number;
  rank: number;
}

export interface ArenaSessionDto {
  id: string;
  classId: string;
  className: string;
  joinPin: string;
  title: string;
  language: TargetLang;
  level: string;
  unitNo: number;
  questionCount: number;
  secondsPerQuestion: number;
  status: LiveArenaStatus;
  currentQuestionIndex: number;
  participants: ArenaParticipantDto[];
}

export interface ArenaQuestionPayload {
  index: number;
  total: number;
  prompt: string;
  options: string[];
  isRtl: boolean;
  grammarTag: string | null;
  seconds: number;
  serverTimeUtc: string;
}

export interface ArenaAnswerAck {
  accepted: boolean;
  isCorrect: boolean;
  points: number;
  totalScore: number;
  streak: number;
}

export interface ArenaQuestionEndedPayload {
  index: number;
  correctIndex: number;
  optionCounts: number[];
  leaderboard: ArenaParticipantDto[];
}

export interface ArenaFinishedPayload {
  sessionId: string;
  podium: ArenaParticipantDto[];
  leaderboard: ArenaParticipantDto[];
}

export interface JoinArenaResult {
  sessionId: string;
  title: string;
  className: string;
  language: TargetLang;
  status: LiveArenaStatus;
  questionCount: number;
  secondsPerQuestion: number;
}

export type ArenaSourceType = 'Global' | 'TenantSet' | 'Mixed';
export type VocabQuestionType = 'TargetToTr' | 'TrToTarget' | 'Cloze';

export interface WordSetDto {
  id: string;
  name: string;
  description: string | null;
  language: TargetLang;
  level: string;
  unitNo: number;
  wordCount: number;
  createdAtUtc: string;
}

export interface PendingResetCodeDto {
  userId: string;
  fullName: string;
  email: string;
  code: string;
  expiresAtUtc: string;
}

// ---- Tenant Settings & SMS ----
export type TenantSmsProvider = 'Mock' | 'Netgsm' | 'IletiMerkezi';
export type SmsLogStatus = 'Sent' | 'Failed' | 'SkippedOptOut';

export interface TenantLanguageDto {
  id: string;
  code: TargetLang;
  name: string;
  isActive: boolean;
  sortOrder: number;
  levelCount: number;
}

export interface TenantLevelDto {
  id: string;
  languageId: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface NotificationSettingsDto {
  smsProvider: TenantSmsProvider;
  smsUsername: string | null;
  hasPassword: boolean;
  smsPasswordMasked?: string | null;
  smsSenderHeader: string | null;
  smsEnabled: boolean;
  autoSmsOnAbsence: boolean;
  autoSmsOnPaymentDue: boolean;
  autoSmsOnExamResult: boolean;
  autoSmsOnMakeupLesson: boolean;
  templateAbsence: string;
  templatePayment: string;
  templateExam: string;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  paymentReminderDaysBefore?: number;
  stripTurkishChars?: boolean;
}

export type ResetPasswordMode = 'TemporaryPassword' | 'ResetToUsername' | 'GenerateResetCode';

export interface AdminResetPasswordResponseDto {
  mode: ResetPasswordMode;
  temporaryPassword: string | null;
  resetCode: string | null;
  expiresAtUtc: string | null;
  mustChangePassword: boolean;
  message: string;
}

export interface SmsLogDto {
  id: string;
  userId: string | null;
  userName: string | null;
  phoneNumber: string;
  eventType: string;
  messageBody: string;
  status: SmsLogStatus;
  providerResponse: string | null;
  createdAtUtc: string;
}
