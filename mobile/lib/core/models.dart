DateTime? _parseDate(dynamic v) {
  if (v == null) return null;
  if (v is DateTime) return v;
  return DateTime.tryParse(v.toString());
}

double _toDouble(dynamic v, [double fallback = 0]) {
  if (v == null) return fallback;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString()) ?? fallback;
}

int _toInt(dynamic v, [int fallback = 0]) {
  if (v == null) return fallback;
  if (v is int) return v;
  if (v is num) return v.toInt();
  return int.tryParse(v.toString()) ?? fallback;
}

List<String> _toStringList(dynamic v) {
  if (v is List) return v.map((e) => e.toString()).toList();
  return const [];
}

class UserModel {
  final String id;
  final String? tenantId;
  final String? tenantName;
  final String email;
  final String fullName;
  final String? phone;
  final String role;
  final String preferredLang;
  final bool isActive;
  final bool smsOptIn;
  final bool emailOptIn;
  final bool pushOptIn;
  final bool mustChangePassword;

  const UserModel({
    required this.id,
    this.tenantId,
    this.tenantName,
    required this.email,
    required this.fullName,
    this.phone,
    required this.role,
    required this.preferredLang,
    required this.isActive,
    this.smsOptIn = true,
    this.emailOptIn = true,
    this.pushOptIn = true,
    this.mustChangePassword = false,
  });

  factory UserModel.fromJson(Map<String, dynamic> j) => UserModel(
        id: j['id'].toString(),
        tenantId: j['tenantId']?.toString(),
        tenantName: j['tenantName']?.toString(),
        email: j['email']?.toString() ?? '',
        fullName: j['fullName']?.toString() ?? '',
        phone: j['phone']?.toString(),
        role: j['role']?.toString() ?? '',
        preferredLang: j['preferredLang']?.toString() ?? 'tr',
        isActive: j['isActive'] as bool? ?? true,
        smsOptIn: j['smsOptIn'] as bool? ?? true,
        emailOptIn: j['emailOptIn'] as bool? ?? true,
        pushOptIn: j['pushOptIn'] as bool? ?? true,
        mustChangePassword: j['mustChangePassword'] as bool? ?? false,
      );

  UserModel copyWith({
    bool? mustChangePassword,
  }) =>
      UserModel(
        id: id,
        tenantId: tenantId,
        tenantName: tenantName,
        email: email,
        fullName: fullName,
        phone: phone,
        role: role,
        preferredLang: preferredLang,
        isActive: isActive,
        smsOptIn: smsOptIn,
        emailOptIn: emailOptIn,
        pushOptIn: pushOptIn,
        mustChangePassword: mustChangePassword ?? this.mustChangePassword,
      );

  bool get isStaff => role == 'Teacher' || role == 'Director';
  bool get isStudent => role == 'Student';
  bool get isParent => role == 'Parent';
  bool get isTeacher => role == 'Teacher';
  bool get isDirector => role == 'Director';
}

class ClassModel {
  final String id;
  final String name;
  final String languageId;
  final String? levelId;
  final String teacherId;

  const ClassModel({
    required this.id,
    required this.name,
    required this.languageId,
    this.levelId,
    required this.teacherId,
  });

  factory ClassModel.fromJson(Map<String, dynamic> j) => ClassModel(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        languageId: j['languageId']?.toString() ?? '',
        levelId: j['levelId']?.toString(),
        teacherId: j['teacherId']?.toString() ?? '',
      );
}

class StudentModel {
  final String id;
  final String fullName;
  final String email;

  const StudentModel({
    required this.id,
    required this.fullName,
    required this.email,
  });

  factory StudentModel.fromJson(Map<String, dynamic> j) => StudentModel(
        id: j['id'].toString(),
        fullName: j['fullName']?.toString() ?? '',
        email: j['email']?.toString() ?? '',
      );
}

class LanguageModel {
  final String id;
  final String code;
  final String name;

  const LanguageModel({
    required this.id,
    required this.code,
    required this.name,
  });

  factory LanguageModel.fromJson(Map<String, dynamic> j) => LanguageModel(
        id: j['id'].toString(),
        code: j['code']?.toString() ?? 'EN',
        name: j['name']?.toString() ?? '',
      );
}

class LevelModel {
  final String id;
  final String languageId;
  final String name;
  final int orderNo;

  const LevelModel({
    required this.id,
    required this.languageId,
    required this.name,
    required this.orderNo,
  });

  factory LevelModel.fromJson(Map<String, dynamic> j) => LevelModel(
        id: j['id'].toString(),
        languageId: j['languageId']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        orderNo: _toInt(j['orderNo']),
      );
}

class UnitModel {
  final String id;
  final String levelId;
  final String title;
  final int orderNo;

  const UnitModel({
    required this.id,
    required this.levelId,
    required this.title,
    required this.orderNo,
  });

  factory UnitModel.fromJson(Map<String, dynamic> j) => UnitModel(
        id: j['id'].toString(),
        levelId: j['levelId']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        orderNo: _toInt(j['orderNo']),
      );
}

class LessonPageModel {
  final String id;
  final String unitId;
  final int pageNo;
  final String title;
  final String contentMarkdown;
  final List<String> exampleSentences;
  final List<String> attachmentUrls;
  final String? audioUrl;
  final bool isPreClassRequired;
  final bool isCompletedByMe;

  const LessonPageModel({
    required this.id,
    required this.unitId,
    required this.pageNo,
    required this.title,
    required this.contentMarkdown,
    required this.exampleSentences,
    required this.attachmentUrls,
    this.audioUrl,
    required this.isPreClassRequired,
    required this.isCompletedByMe,
  });

  factory LessonPageModel.fromJson(Map<String, dynamic> j) => LessonPageModel(
        id: j['id'].toString(),
        unitId: j['unitId']?.toString() ?? '',
        pageNo: _toInt(j['pageNo'], 1),
        title: j['title']?.toString() ?? '',
        contentMarkdown: j['contentMarkdown']?.toString() ?? '',
        exampleSentences: _toStringList(j['exampleSentences']),
        attachmentUrls: _toStringList(j['attachmentUrls']),
        audioUrl: j['audioUrl']?.toString(),
        isPreClassRequired: j['isPreClassRequired'] as bool? ?? false,
        isCompletedByMe: j['isCompletedByMe'] as bool? ?? false,
      );

  LessonPageModel copyWith({bool? isCompletedByMe}) => LessonPageModel(
        id: id,
        unitId: unitId,
        pageNo: pageNo,
        title: title,
        contentMarkdown: contentMarkdown,
        exampleSentences: exampleSentences,
        attachmentUrls: attachmentUrls,
        audioUrl: audioUrl,
        isPreClassRequired: isPreClassRequired,
        isCompletedByMe: isCompletedByMe ?? this.isCompletedByMe,
      );
}

class SubmissionModel {
  final String id;
  final String homeworkId;
  final String content;
  final String? attachmentUrl;
  final DateTime? submittedAtUtc;
  final bool isLate;
  final double? score;
  final String? feedback;

  const SubmissionModel({
    required this.id,
    required this.homeworkId,
    required this.content,
    this.attachmentUrl,
    this.submittedAtUtc,
    required this.isLate,
    this.score,
    this.feedback,
  });

  factory SubmissionModel.fromJson(Map<String, dynamic> j) => SubmissionModel(
        id: j['id'].toString(),
        homeworkId: j['homeworkId']?.toString() ?? '',
        content: j['content']?.toString() ?? '',
        attachmentUrl: j['attachmentUrl']?.toString(),
        submittedAtUtc: _parseDate(j['submittedAtUtc']),
        isLate: j['isLate'] as bool? ?? false,
        score: j['score'] == null ? null : _toDouble(j['score']),
        feedback: j['feedback']?.toString(),
      );
}

class HomeworkModel {
  final String id;
  final String classId;
  final String title;
  final String description;
  final String? unitId;
  final String? lessonPageId;
  final DateTime? dueAtUtc;
  final double maxScore;
  final SubmissionModel? mySubmission;

  const HomeworkModel({
    required this.id,
    required this.classId,
    required this.title,
    required this.description,
    this.unitId,
    this.lessonPageId,
    this.dueAtUtc,
    required this.maxScore,
    this.mySubmission,
  });

  factory HomeworkModel.fromJson(Map<String, dynamic> j) => HomeworkModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        description: j['description']?.toString() ?? '',
        unitId: j['unitId']?.toString(),
        lessonPageId: j['lessonPageId']?.toString(),
        dueAtUtc: _parseDate(j['dueAtUtc']),
        maxScore: _toDouble(j['maxScore'], 100),
        mySubmission: j['mySubmission'] is Map<String, dynamic>
            ? SubmissionModel.fromJson(
                j['mySubmission'] as Map<String, dynamic>)
            : null,
      );
}

class AttendanceRecordModel {
  final String id;
  final String studentId;
  final String studentName;
  final String status;
  final String? note;

  const AttendanceRecordModel({
    required this.id,
    required this.studentId,
    required this.studentName,
    required this.status,
    this.note,
  });

  factory AttendanceRecordModel.fromJson(Map<String, dynamic> j) =>
      AttendanceRecordModel(
        id: j['id'].toString(),
        studentId: j['studentId']?.toString() ?? '',
        studentName: j['studentName']?.toString() ?? '',
        status: j['status']?.toString() ?? 'Present',
        note: j['note']?.toString(),
      );
}

class AttendanceSessionModel {
  final String id;
  final String classId;
  final DateTime? lessonAtUtc;
  final int present;
  final int absent;
  final int late;
  final int excused;
  final List<AttendanceRecordModel> records;

  const AttendanceSessionModel({
    required this.id,
    required this.classId,
    this.lessonAtUtc,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.records,
  });

  factory AttendanceSessionModel.fromJson(Map<String, dynamic> j) =>
      AttendanceSessionModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        lessonAtUtc: _parseDate(j['lessonAtUtc']),
        present: _toInt(j['present']),
        absent: _toInt(j['absent']),
        late: _toInt(j['late']),
        excused: _toInt(j['excused']),
        records: (j['records'] as List? ?? const [])
            .map((e) =>
                AttendanceRecordModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class StudentAttendanceItemModel {
  final String sessionId;
  final String classId;
  final String className;
  final DateTime? lessonAtUtc;
  final String status;
  final String? note;

  const StudentAttendanceItemModel({
    required this.sessionId,
    required this.classId,
    required this.className,
    this.lessonAtUtc,
    required this.status,
    this.note,
  });

  factory StudentAttendanceItemModel.fromJson(Map<String, dynamic> j) =>
      StudentAttendanceItemModel(
        sessionId: j['sessionId'].toString(),
        classId: j['classId']?.toString() ?? '',
        className: j['className']?.toString() ?? '',
        lessonAtUtc: _parseDate(j['lessonAtUtc']),
        status: j['status']?.toString() ?? 'Present',
        note: j['note']?.toString(),
      );
}

class StudentAttendanceModel {
  final String studentId;
  final String studentName;
  final int total;
  final int present;
  final int absent;
  final int late;
  final int excused;
  final double attendancePercent;
  final List<StudentAttendanceItemModel> items;

  const StudentAttendanceModel({
    required this.studentId,
    required this.studentName,
    required this.total,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.attendancePercent,
    required this.items,
  });

  factory StudentAttendanceModel.fromJson(Map<String, dynamic> j) =>
      StudentAttendanceModel(
        studentId: j['studentId'].toString(),
        studentName: j['studentName']?.toString() ?? '',
        total: _toInt(j['total']),
        present: _toInt(j['present']),
        absent: _toInt(j['absent']),
        late: _toInt(j['late']),
        excused: _toInt(j['excused']),
        attendancePercent: _toDouble(j['attendancePercent']),
        items: (j['items'] as List? ?? const [])
            .map((e) =>
                StudentAttendanceItemModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class ClassAttendanceSummaryModel {
  final String classId;
  final String className;
  final int sessions;
  final int present;
  final int absent;
  final int late;
  final int excused;
  final double attendancePercent;

  const ClassAttendanceSummaryModel({
    required this.classId,
    required this.className,
    required this.sessions,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.attendancePercent,
  });

  factory ClassAttendanceSummaryModel.fromJson(Map<String, dynamic> j) =>
      ClassAttendanceSummaryModel(
        classId: j['classId'].toString(),
        className: j['className']?.toString() ?? '',
        sessions: _toInt(j['sessions']),
        present: _toInt(j['present']),
        absent: _toInt(j['absent']),
        late: _toInt(j['late']),
        excused: _toInt(j['excused']),
        attendancePercent: _toDouble(j['attendancePercent']),
      );
}

class ExamSummaryModel {
  final String id;
  final String? classId;
  final String? className;
  final String title;
  final DateTime? startsAtUtc;
  final DateTime? endsAtUtc;
  final bool isPublished;
  final int questionCount;
  final bool isSubmitted;
  final DateTime? submittedAtUtc;
  final double? score;
  final double? maxScore;
  final double? percent;

  const ExamSummaryModel({
    required this.id,
    this.classId,
    this.className,
    required this.title,
    this.startsAtUtc,
    this.endsAtUtc,
    this.isPublished = true,
    this.questionCount = 0,
    this.isSubmitted = false,
    this.submittedAtUtc,
    this.score,
    this.maxScore,
    this.percent,
  });

  factory ExamSummaryModel.fromClassJson(Map<String, dynamic> j) =>
      ExamSummaryModel(
        id: j['id'].toString(),
        title: j['title']?.toString() ?? '',
        startsAtUtc: _parseDate(j['startsAtUtc']),
        endsAtUtc: _parseDate(j['endsAtUtc']),
        isPublished: j['isPublished'] as bool? ?? false,
        questionCount: _toInt(j['questionCount']),
      );

  factory ExamSummaryModel.fromStudentJson(Map<String, dynamic> j) =>
      ExamSummaryModel(
        id: j['examId'].toString(),
        classId: j['classId']?.toString(),
        className: j['className']?.toString(),
        title: j['title']?.toString() ?? '',
        startsAtUtc: _parseDate(j['startsAtUtc']),
        endsAtUtc: _parseDate(j['endsAtUtc']),
        isSubmitted: j['isSubmitted'] as bool? ?? false,
        submittedAtUtc: _parseDate(j['submittedAtUtc']),
        score: j['score'] == null ? null : _toDouble(j['score']),
        maxScore: j['maxScore'] == null ? null : _toDouble(j['maxScore']),
        percent: j['percent'] == null ? null : _toDouble(j['percent']),
      );
}

class ExamOptionModel {
  final String key;
  final String? text;

  const ExamOptionModel({required this.key, this.text});

  factory ExamOptionModel.fromJson(Map<String, dynamic> j) => ExamOptionModel(
        key: j['key']?.toString() ?? '',
        text: j['text']?.toString(),
      );
}

class ExamQuestionModel {
  final String id;
  final int orderNo;
  final String mode;
  final String? text;
  final String? imageUrl;
  final int optionCount;
  final List<ExamOptionModel> options;
  final String? unitId;
  final String? topicTag;
  final double points;
  final String? correctOptionKey;

  const ExamQuestionModel({
    required this.id,
    required this.orderNo,
    required this.mode,
    this.text,
    this.imageUrl,
    required this.optionCount,
    required this.options,
    this.unitId,
    this.topicTag,
    required this.points,
    this.correctOptionKey,
  });

  factory ExamQuestionModel.fromJson(Map<String, dynamic> j) =>
      ExamQuestionModel(
        id: j['id'].toString(),
        orderNo: _toInt(j['orderNo'], 1),
        mode: j['mode']?.toString() ?? 'Text',
        text: j['text']?.toString(),
        imageUrl: j['imageUrl']?.toString(),
        optionCount: _toInt(j['optionCount'], 4),
        options: (j['options'] as List? ?? const [])
            .map((e) => ExamOptionModel.fromJson(e as Map<String, dynamic>))
            .toList(),
        unitId: j['unitId']?.toString(),
        topicTag: j['topicTag']?.toString(),
        points: _toDouble(j['points'], 1),
        correctOptionKey: j['correctOptionKey']?.toString(),
      );
}

class ExamModel {
  final String id;
  final String classId;
  final String title;
  final DateTime? startsAtUtc;
  final DateTime? endsAtUtc;
  final bool isPublished;
  final List<ExamQuestionModel> questions;

  const ExamModel({
    required this.id,
    required this.classId,
    required this.title,
    this.startsAtUtc,
    this.endsAtUtc,
    required this.isPublished,
    required this.questions,
  });

  factory ExamModel.fromJson(Map<String, dynamic> j) => ExamModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        startsAtUtc: _parseDate(j['startsAtUtc']),
        endsAtUtc: _parseDate(j['endsAtUtc']),
        isPublished: j['isPublished'] as bool? ?? false,
        questions: (j['questions'] as List? ?? const [])
            .map((e) => ExamQuestionModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo)),
      );
}

class UnitAnalyticsModel {
  final String? unitId;
  final String unitTitle;
  final int total;
  final int correct;
  final int wrong;
  final int unanswered;
  final double successPercent;

  const UnitAnalyticsModel({
    this.unitId,
    required this.unitTitle,
    required this.total,
    required this.correct,
    required this.wrong,
    required this.unanswered,
    required this.successPercent,
  });

  factory UnitAnalyticsModel.fromJson(Map<String, dynamic> j) =>
      UnitAnalyticsModel(
        unitId: j['unitId']?.toString(),
        unitTitle: j['unitTitle']?.toString() ?? 'Genel',
        total: _toInt(j['total']),
        correct: _toInt(j['correct']),
        wrong: _toInt(j['wrong']),
        unanswered: _toInt(j['unanswered']),
        successPercent: _toDouble(j['successPercent']),
      );
}

class QuestionResultModel {
  final String questionId;
  final int orderNo;
  final String? selectedOptionKey;
  final String correctOptionKey;
  final bool isCorrect;

  const QuestionResultModel({
    required this.questionId,
    required this.orderNo,
    this.selectedOptionKey,
    required this.correctOptionKey,
    required this.isCorrect,
  });

  factory QuestionResultModel.fromJson(Map<String, dynamic> j) =>
      QuestionResultModel(
        questionId: j['questionId'].toString(),
        orderNo: _toInt(j['orderNo'], 1),
        selectedOptionKey: j['selectedOptionKey']?.toString(),
        correctOptionKey: j['correctOptionKey']?.toString() ?? '',
        isCorrect: j['isCorrect'] as bool? ?? false,
      );
}

class ExamAnalyticsModel {
  final String examId;
  final String examTitle;
  final String studentId;
  final DateTime? submittedAtUtc;
  final double score;
  final double maxScore;
  final double percent;
  final int totalQuestions;
  final int correct;
  final int wrong;
  final int unanswered;
  final List<UnitAnalyticsModel> units;
  final List<QuestionResultModel> questions;

  const ExamAnalyticsModel({
    required this.examId,
    required this.examTitle,
    required this.studentId,
    this.submittedAtUtc,
    required this.score,
    required this.maxScore,
    required this.percent,
    required this.totalQuestions,
    required this.correct,
    required this.wrong,
    required this.unanswered,
    required this.units,
    required this.questions,
  });

  factory ExamAnalyticsModel.fromJson(Map<String, dynamic> j) =>
      ExamAnalyticsModel(
        examId: j['examId'].toString(),
        examTitle: j['examTitle']?.toString() ?? '',
        studentId: j['studentId']?.toString() ?? '',
        submittedAtUtc: _parseDate(j['submittedAtUtc']),
        score: _toDouble(j['score']),
        maxScore: _toDouble(j['maxScore']),
        percent: _toDouble(j['percent']),
        totalQuestions: _toInt(j['totalQuestions']),
        correct: _toInt(j['correct']),
        wrong: _toInt(j['wrong']),
        unanswered: _toInt(j['unanswered']),
        units: (j['units'] as List? ?? const [])
            .map((e) => UnitAnalyticsModel.fromJson(e as Map<String, dynamic>))
            .toList(),
        questions: (j['questions'] as List? ?? const [])
            .map((e) => QuestionResultModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo)),
      );
}

class ClassExamReportModel {
  final String classId;
  final String className;
  final int examCount;
  final int publishedCount;
  final int attemptCount;
  final double averagePercent;

  const ClassExamReportModel({
    required this.classId,
    required this.className,
    required this.examCount,
    required this.publishedCount,
    required this.attemptCount,
    required this.averagePercent,
  });

  factory ClassExamReportModel.fromJson(Map<String, dynamic> j) =>
      ClassExamReportModel(
        classId: j['classId'].toString(),
        className: j['className']?.toString() ?? '',
        examCount: _toInt(j['examCount']),
        publishedCount: _toInt(j['publishedCount']),
        attemptCount: _toInt(j['attemptCount']),
        averagePercent: _toDouble(j['averagePercent']),
      );
}

class ModeProgressModel {
  final String mode;
  final double bestPercent;
  final bool passed;
  final int attempts;

  const ModeProgressModel({
    required this.mode,
    required this.bestPercent,
    required this.passed,
    required this.attempts,
  });

  factory ModeProgressModel.fromJson(Map<String, dynamic> j) =>
      ModeProgressModel(
        mode: j['mode']?.toString() ?? '',
        bestPercent: _toDouble(j['bestPercent']),
        passed: j['passed'] as bool? ?? false,
        attempts: _toInt(j['attempts']),
      );
}

class StudentGameProgressModel {
  final bool completed;
  final List<ModeProgressModel> modes;

  const StudentGameProgressModel({
    required this.completed,
    required this.modes,
  });

  factory StudentGameProgressModel.fromJson(Map<String, dynamic> j) =>
      StudentGameProgressModel(
        completed: j['completed'] as bool? ?? false,
        modes: (j['modes'] as List? ?? const [])
            .map((e) => ModeProgressModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class GameAssignmentModel {
  final String id;
  final String classId;
  final String title;
  final String language;
  final String level;
  final int unitNo;
  final List<String> modes;
  final double minSuccessPercent;
  final DateTime? dueAtUtc;
  final StudentGameProgressModel? myProgress;

  const GameAssignmentModel({
    required this.id,
    required this.classId,
    required this.title,
    required this.language,
    required this.level,
    required this.unitNo,
    required this.modes,
    required this.minSuccessPercent,
    this.dueAtUtc,
    this.myProgress,
  });

  factory GameAssignmentModel.fromJson(Map<String, dynamic> j) =>
      GameAssignmentModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        language: j['language']?.toString() ?? 'EN',
        level: j['level']?.toString() ?? 'A1',
        unitNo: _toInt(j['unitNo'], 1),
        modes: _toStringList(j['modes']),
        minSuccessPercent: _toDouble(j['minSuccessPercent'], 70),
        dueAtUtc: _parseDate(j['dueAtUtc']),
        myProgress: j['myProgress'] is Map<String, dynamic>
            ? StudentGameProgressModel.fromJson(
                j['myProgress'] as Map<String, dynamic>)
            : null,
      );
}

class GameQuestionModel {
  final int orderNo;
  final String itemId;
  final String kind;
  final bool isRtl;
  final String? prompt;
  final String? back;
  final String? hint;
  final String? grammarTag;
  final String? audioUrl;
  final String? ttsText;
  final List<String> tokens;
  final int? blankIndex;
  final List<String> options;
  final String? translationTr;

  const GameQuestionModel({
    required this.orderNo,
    required this.itemId,
    required this.kind,
    required this.isRtl,
    this.prompt,
    this.back,
    this.hint,
    this.grammarTag,
    this.audioUrl,
    this.ttsText,
    required this.tokens,
    this.blankIndex,
    required this.options,
    this.translationTr,
  });

  factory GameQuestionModel.fromJson(Map<String, dynamic> j) =>
      GameQuestionModel(
        orderNo: _toInt(j['orderNo'], 1),
        itemId: j['itemId'].toString(),
        kind: j['kind']?.toString() ?? 'Vocabulary',
        isRtl: j['isRtl'] as bool? ?? false,
        prompt: j['prompt']?.toString(),
        back: j['back']?.toString(),
        hint: j['hint']?.toString(),
        grammarTag: j['grammarTag']?.toString(),
        audioUrl: j['audioUrl']?.toString(),
        ttsText: j['ttsText']?.toString(),
        tokens: _toStringList(j['tokens']),
        blankIndex: j['blankIndex'] == null ? null : _toInt(j['blankIndex']),
        options: _toStringList(j['options']),
        translationTr: j['translationTr']?.toString(),
      );
}

class GameSessionModel {
  final String sessionId;
  final String mode;
  final String language;
  final String level;
  final int unitNo;
  final String? classId;
  final String? assignmentId;
  final List<GameQuestionModel> questions;

  const GameSessionModel({
    required this.sessionId,
    required this.mode,
    required this.language,
    required this.level,
    required this.unitNo,
    this.classId,
    this.assignmentId,
    required this.questions,
  });

  factory GameSessionModel.fromJson(Map<String, dynamic> j) => GameSessionModel(
        sessionId: j['sessionId'].toString(),
        mode: j['mode']?.toString() ?? 'Flashcards',
        language: j['language']?.toString() ?? 'EN',
        level: j['level']?.toString() ?? 'A1',
        unitNo: _toInt(j['unitNo'], 1),
        classId: j['classId']?.toString(),
        assignmentId: j['assignmentId']?.toString(),
        questions: (j['questions'] as List? ?? const [])
            .map((e) => GameQuestionModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo)),
      );
}

class SessionItemResultModel {
  final int orderNo;
  final String itemId;
  final bool isCorrect;
  final String? yourAnswer;
  final String correctAnswer;
  final String? explanation;

  const SessionItemResultModel({
    required this.orderNo,
    required this.itemId,
    required this.isCorrect,
    this.yourAnswer,
    required this.correctAnswer,
    this.explanation,
  });

  factory SessionItemResultModel.fromJson(Map<String, dynamic> j) =>
      SessionItemResultModel(
        orderNo: _toInt(j['orderNo'], 1),
        itemId: j['itemId'].toString(),
        isCorrect: j['isCorrect'] as bool? ?? false,
        yourAnswer: j['yourAnswer']?.toString(),
        correctAnswer: j['correctAnswer']?.toString() ?? '',
        explanation: j['explanation']?.toString(),
      );
}

class SessionResultModel {
  final String sessionId;
  final String mode;
  final int itemCount;
  final int correctCount;
  final double successPercent;
  final int score;
  final int xp;
  final bool? passed;
  final double? requiredPercent;
  final List<SessionItemResultModel> items;

  const SessionResultModel({
    required this.sessionId,
    required this.mode,
    required this.itemCount,
    required this.correctCount,
    required this.successPercent,
    required this.score,
    required this.xp,
    this.passed,
    this.requiredPercent,
    required this.items,
  });

  factory SessionResultModel.fromJson(Map<String, dynamic> j) =>
      SessionResultModel(
        sessionId: j['sessionId'].toString(),
        mode: j['mode']?.toString() ?? '',
        itemCount: _toInt(j['itemCount']),
        correctCount: _toInt(j['correctCount']),
        successPercent: _toDouble(j['successPercent']),
        score: _toInt(j['score']),
        xp: _toInt(j['xp']),
        passed: j['passed'] as bool?,
        requiredPercent: j['requiredPercent'] == null
            ? null
            : _toDouble(j['requiredPercent']),
        items: (j['items'] as List? ?? const [])
            .map((e) =>
                SessionItemResultModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo)),
      );
}

class LeaderboardEntryModel {
  final int rank;
  final String studentId;
  final String fullName;
  final int xp;
  final int sessions;
  final bool isMe;

  const LeaderboardEntryModel({
    required this.rank,
    required this.studentId,
    required this.fullName,
    required this.xp,
    required this.sessions,
    required this.isMe,
  });

  factory LeaderboardEntryModel.fromJson(Map<String, dynamic> j) =>
      LeaderboardEntryModel(
        rank: _toInt(j['rank'], 1),
        studentId: j['studentId'].toString(),
        fullName: j['fullName']?.toString() ?? '',
        xp: _toInt(j['xp']),
        sessions: _toInt(j['sessions']),
        isMe: j['isMe'] as bool? ?? false,
      );
}

class LeaderboardModel {
  final String classId;
  final DateTime? weekStartUtc;
  final DateTime? weekEndUtc;
  final List<LeaderboardEntryModel> entries;

  const LeaderboardModel({
    required this.classId,
    this.weekStartUtc,
    this.weekEndUtc,
    required this.entries,
  });

  factory LeaderboardModel.fromJson(Map<String, dynamic> j) => LeaderboardModel(
        classId: j['classId'].toString(),
        weekStartUtc: _parseDate(j['weekStartUtc']),
        weekEndUtc: _parseDate(j['weekEndUtc']),
        entries: (j['entries'] as List? ?? const [])
            .map((e) =>
                LeaderboardEntryModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class ChatSettingsModel {
  final String classId;
  final bool announcementOnly;
  final String? quietHoursStart;
  final String? quietHoursEnd;

  const ChatSettingsModel({
    required this.classId,
    required this.announcementOnly,
    this.quietHoursStart,
    this.quietHoursEnd,
  });

  factory ChatSettingsModel.fromJson(Map<String, dynamic> j) =>
      ChatSettingsModel(
        classId: j['classId']?.toString() ?? '',
        announcementOnly: j['announcementOnly'] as bool? ?? false,
        quietHoursStart: j['quietHoursStart']?.toString(),
        quietHoursEnd: j['quietHoursEnd']?.toString(),
      );

  bool get hasQuietHours =>
      quietHoursStart != null &&
      quietHoursStart!.isNotEmpty &&
      quietHoursEnd != null &&
      quietHoursEnd!.isNotEmpty;
}

class ChatRoomModel {
  final String classId;
  final String className;
  final ChatSettingsModel settings;
  final bool canWriteNow;
  final DateTime? lastMessageAtUtc;
  final String? lastMessagePreview;

  const ChatRoomModel({
    required this.classId,
    required this.className,
    required this.settings,
    required this.canWriteNow,
    this.lastMessageAtUtc,
    this.lastMessagePreview,
  });

  factory ChatRoomModel.fromJson(Map<String, dynamic> j) => ChatRoomModel(
        classId: j['classId'].toString(),
        className: j['className']?.toString() ?? '',
        settings: ChatSettingsModel.fromJson(
          (j['settings'] as Map<String, dynamic>?) ?? const {},
        ),
        canWriteNow: j['canWriteNow'] as bool? ?? true,
        lastMessageAtUtc: _parseDate(j['lastMessageAtUtc']),
        lastMessagePreview: j['lastMessagePreview']?.toString(),
      );
}

class ChatMessageModel {
  final String id;
  final String classId;
  final String senderId;
  final String senderName;
  final String senderRole;
  final String body;
  final DateTime? sentAtUtc;
  final bool isDeleted;

  const ChatMessageModel({
    required this.id,
    required this.classId,
    required this.senderId,
    required this.senderName,
    required this.senderRole,
    required this.body,
    this.sentAtUtc,
    required this.isDeleted,
  });

  factory ChatMessageModel.fromJson(Map<String, dynamic> j) => ChatMessageModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        senderId: j['senderId']?.toString() ?? '',
        senderName: j['senderName']?.toString() ?? '',
        senderRole: j['senderRole']?.toString() ?? '',
        body: j['body']?.toString() ?? '',
        sentAtUtc: _parseDate(j['sentAtUtc']),
        isDeleted: j['isDeleted'] as bool? ?? false,
      );

  ChatMessageModel copyAsDeleted() => ChatMessageModel(
        id: id,
        classId: classId,
        senderId: senderId,
        senderName: senderName,
        senderRole: senderRole,
        body: '',
        sentAtUtc: sentAtUtc,
        isDeleted: true,
      );
}

class SlotModel {
  final String id;
  final String ownerId;
  final DateTime? startsAtUtc;
  final DateTime? endsAtUtc;
  final int slotMinutes;
  final bool isBooked;

  const SlotModel({
    required this.id,
    required this.ownerId,
    this.startsAtUtc,
    this.endsAtUtc,
    required this.slotMinutes,
    required this.isBooked,
  });

  factory SlotModel.fromJson(Map<String, dynamic> j) => SlotModel(
        id: j['id'].toString(),
        ownerId: j['ownerId']?.toString() ?? '',
        startsAtUtc: _parseDate(j['startsAtUtc']),
        endsAtUtc: _parseDate(j['endsAtUtc']),
        slotMinutes: _toInt(j['slotMinutes'], 30),
        isBooked: j['isBooked'] as bool? ?? false,
      );
}

class AppointmentOwnerModel {
  final String id;
  final String fullName;
  final String role;
  final int availableSlotCount;

  const AppointmentOwnerModel({
    required this.id,
    required this.fullName,
    required this.role,
    this.availableSlotCount = 0,
  });

  factory AppointmentOwnerModel.fromJson(Map<String, dynamic> j) =>
      AppointmentOwnerModel(
        id: j['id'].toString(),
        fullName: j['fullName']?.toString() ?? '',
        role: j['role']?.toString() ?? '',
        availableSlotCount: (j['availableSlotCount'] as num?)?.toInt() ?? 0,
      );
}

class AppointmentModel {
  final String id;
  final String slotId;
  final String ownerId;
  final String ownerName;
  final String parentId;
  final String parentName;
  final String studentId;
  final String studentName;
  final DateTime? startsAtUtc;
  final DateTime? endsAtUtc;
  final String status;
  final String? note;
  final String? responseNote;

  const AppointmentModel({
    required this.id,
    required this.slotId,
    required this.ownerId,
    required this.ownerName,
    required this.parentId,
    required this.parentName,
    required this.studentId,
    required this.studentName,
    this.startsAtUtc,
    this.endsAtUtc,
    required this.status,
    this.note,
    this.responseNote,
  });

  factory AppointmentModel.fromJson(Map<String, dynamic> j) => AppointmentModel(
        id: j['id'].toString(),
        slotId: j['slotId']?.toString() ?? '',
        ownerId: j['ownerId']?.toString() ?? '',
        ownerName: j['ownerName']?.toString() ?? '',
        parentId: j['parentId']?.toString() ?? '',
        parentName: j['parentName']?.toString() ?? '',
        studentId: j['studentId']?.toString() ?? '',
        studentName: j['studentName']?.toString() ?? '',
        startsAtUtc: _parseDate(j['startsAtUtc']),
        endsAtUtc: _parseDate(j['endsAtUtc']),
        status: j['status']?.toString() ?? 'Requested',
        note: j['note']?.toString(),
        responseNote: j['responseNote']?.toString(),
      );
}

class NotificationModel {
  final String id;
  final String type;
  final String title;
  final String body;
  final String? relatedId;
  final DateTime? createdAtUtc;
  final DateTime? readAtUtc;

  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    this.relatedId,
    this.createdAtUtc,
    this.readAtUtc,
  });

  factory NotificationModel.fromJson(Map<String, dynamic> j) =>
      NotificationModel(
        id: j['id'].toString(),
        type: j['type']?.toString() ?? '',
        title: j['title']?.toString() ?? '',
        body: j['body']?.toString() ?? '',
        relatedId: j['relatedId']?.toString(),
        createdAtUtc: _parseDate(j['createdAtUtc']),
        readAtUtc: _parseDate(j['readAtUtc']),
      );

  bool get isRead => readAtUtc != null;
}

class BrandingModel {
  final String tenantId;
  final String name;
  final String? logoUrl;
  final String? primaryColorHex;
  final String? planName;
  final int maxStudents;
  final int maxTeachers;
  final int monthlySmsQuota;
  final int usedSmsThisMonth;
  final DateTime? subscriptionEndsAtUtc;

  const BrandingModel({
    required this.tenantId,
    required this.name,
    this.logoUrl,
    this.primaryColorHex,
    this.planName,
    required this.maxStudents,
    required this.maxTeachers,
    required this.monthlySmsQuota,
    required this.usedSmsThisMonth,
    this.subscriptionEndsAtUtc,
  });

  factory BrandingModel.fromJson(Map<String, dynamic> j) => BrandingModel(
        tenantId: j['tenantId']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        logoUrl: j['logoUrl']?.toString(),
        primaryColorHex: j['primaryColorHex']?.toString(),
        planName: j['planName']?.toString(),
        maxStudents: _toInt(j['maxStudents']),
        maxTeachers: _toInt(j['maxTeachers']),
        monthlySmsQuota: _toInt(j['monthlySmsQuota']),
        usedSmsThisMonth: _toInt(j['usedSmsThisMonth']),
        subscriptionEndsAtUtc: _parseDate(j['subscriptionEndsAtUtc']),
      );
}

class InstallmentModel {
  final String id;
  final String contractId;
  final int installmentNo;
  final DateTime? dueDateUtc;
  final double amount;
  final double paidAmount;
  final String status;

  const InstallmentModel({
    required this.id,
    required this.contractId,
    required this.installmentNo,
    this.dueDateUtc,
    required this.amount,
    required this.paidAmount,
    required this.status,
  });

  factory InstallmentModel.fromJson(Map<String, dynamic> j) => InstallmentModel(
        id: j['id'].toString(),
        contractId: j['contractId']?.toString() ?? '',
        installmentNo: _toInt(j['installmentNo'], 1),
        dueDateUtc: _parseDate(j['dueDateUtc']),
        amount: _toDouble(j['amount']),
        paidAmount: _toDouble(j['paidAmount']),
        status: j['status']?.toString() ?? 'Pending',
      );
}

class ContractModel {
  final String id;
  final String studentId;
  final String studentName;
  final String? classId;
  final String? className;
  final String courseLabel;
  final double totalAmount;
  final double discountAmount;
  final double downPayment;
  final double netAmount;
  final double paidTotal;
  final double remainingTotal;
  final int installmentCount;
  final DateTime? firstDueDateUtc;
  final String? note;
  final DateTime? createdAtUtc;
  final List<InstallmentModel> installments;

  const ContractModel({
    required this.id,
    required this.studentId,
    required this.studentName,
    this.classId,
    this.className,
    required this.courseLabel,
    required this.totalAmount,
    required this.discountAmount,
    required this.downPayment,
    required this.netAmount,
    required this.paidTotal,
    required this.remainingTotal,
    required this.installmentCount,
    this.firstDueDateUtc,
    this.note,
    this.createdAtUtc,
    required this.installments,
  });

  factory ContractModel.fromJson(Map<String, dynamic> j) => ContractModel(
        id: j['id'].toString(),
        studentId: j['studentId']?.toString() ?? '',
        studentName: j['studentName']?.toString() ?? '',
        classId: j['classId']?.toString(),
        className: j['className']?.toString(),
        courseLabel: j['courseLabel']?.toString() ?? '',
        totalAmount: _toDouble(j['totalAmount']),
        discountAmount: _toDouble(j['discountAmount']),
        downPayment: _toDouble(j['downPayment']),
        netAmount: _toDouble(j['netAmount']),
        paidTotal: _toDouble(j['paidTotal']),
        remainingTotal: _toDouble(j['remainingTotal']),
        installmentCount: _toInt(j['installmentCount']),
        firstDueDateUtc: _parseDate(j['firstDueDateUtc']),
        note: j['note']?.toString(),
        createdAtUtc: _parseDate(j['createdAtUtc']),
        installments: (j['installments'] as List? ?? const [])
            .map((e) => InstallmentModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.installmentNo.compareTo(b.installmentNo)),
      );
}

class CashFlowSummaryModel {
  final double collectedThisMonth;
  final double pendingTotal;
  final double overdueTotal;
  final int totalContracts;
  final int overdueInstallmentCount;
  final int activeStudentContracts;

  const CashFlowSummaryModel({
    required this.collectedThisMonth,
    required this.pendingTotal,
    required this.overdueTotal,
    required this.totalContracts,
    required this.overdueInstallmentCount,
    required this.activeStudentContracts,
  });

  factory CashFlowSummaryModel.fromJson(Map<String, dynamic> j) =>
      CashFlowSummaryModel(
        collectedThisMonth: _toDouble(j['collectedThisMonth']),
        pendingTotal: _toDouble(j['pendingTotal']),
        overdueTotal: _toDouble(j['overdueTotal']),
        totalContracts: _toInt(j['totalContracts']),
        overdueInstallmentCount: _toInt(j['overdueInstallmentCount']),
        activeStudentContracts: _toInt(j['activeStudentContracts']),
      );
}

class ScheduleSlotModel {
  final String id;
  final String classId;
  final String className;
  final String? teacherId;
  final String teacherName;
  final String? roomId;
  final String? roomName;
  final String dayOfWeek;
  final String startTime;
  final String endTime;

  const ScheduleSlotModel({
    required this.id,
    required this.classId,
    required this.className,
    this.teacherId,
    required this.teacherName,
    this.roomId,
    this.roomName,
    required this.dayOfWeek,
    required this.startTime,
    required this.endTime,
  });

  factory ScheduleSlotModel.fromJson(Map<String, dynamic> j) =>
      ScheduleSlotModel(
        id: j['id'].toString(),
        classId: j['classId']?.toString() ?? '',
        className: j['className']?.toString() ?? '',
        teacherId: j['teacherId']?.toString(),
        teacherName: j['teacherName']?.toString() ?? '',
        roomId: j['roomId']?.toString(),
        roomName: j['roomName']?.toString(),
        dayOfWeek: j['dayOfWeek']?.toString() ?? '',
        startTime: j['startTime']?.toString() ?? '',
        endTime: j['endTime']?.toString() ?? '',
      );
}

class MakeupLessonModel {
  final String id;
  final String studentId;
  final String studentName;
  final String? classId;
  final String? className;
  final String? teacherId;
  final String teacherName;
  final String? roomId;
  final String? roomName;
  final DateTime? scheduledAtUtc;
  final int durationMinutes;
  final String? topic;
  final String? note;
  final String status;
  final DateTime? completedAtUtc;

  const MakeupLessonModel({
    required this.id,
    required this.studentId,
    required this.studentName,
    this.classId,
    this.className,
    this.teacherId,
    required this.teacherName,
    this.roomId,
    this.roomName,
    this.scheduledAtUtc,
    required this.durationMinutes,
    this.topic,
    this.note,
    required this.status,
    this.completedAtUtc,
  });

  factory MakeupLessonModel.fromJson(Map<String, dynamic> j) =>
      MakeupLessonModel(
        id: j['id'].toString(),
        studentId: j['studentId']?.toString() ?? '',
        studentName: j['studentName']?.toString() ?? '',
        classId: j['classId']?.toString(),
        className: j['className']?.toString(),
        teacherId: j['teacherId']?.toString(),
        teacherName: j['teacherName']?.toString() ?? '',
        roomId: j['roomId']?.toString(),
        roomName: j['roomName']?.toString(),
        scheduledAtUtc: _parseDate(j['scheduledAtUtc']),
        durationMinutes: _toInt(j['durationMinutes']),
        topic: j['topic']?.toString(),
        note: j['note']?.toString(),
        status: j['status']?.toString() ?? 'Scheduled',
        completedAtUtc: _parseDate(j['completedAtUtc']),
      );
}

class CertificateModel {
  final String id;
  final String verificationCode;
  final String studentId;
  final String studentName;
  final String language;
  final String completedLevel;
  final DateTime? completedAtUtc;
  final String? note;
  final DateTime? createdAtUtc;

  const CertificateModel({
    required this.id,
    required this.verificationCode,
    required this.studentId,
    required this.studentName,
    required this.language,
    required this.completedLevel,
    this.completedAtUtc,
    this.note,
    this.createdAtUtc,
  });

  factory CertificateModel.fromJson(Map<String, dynamic> j) =>
      CertificateModel(
        id: j['id'].toString(),
        verificationCode: j['verificationCode']?.toString() ?? '',
        studentId: j['studentId']?.toString() ?? '',
        studentName: j['studentName']?.toString() ?? '',
        language: j['language']?.toString() ?? '',
        completedLevel: j['completedLevel']?.toString() ?? '',
        completedAtUtc: _parseDate(j['completedAtUtc']),
        note: j['note']?.toString(),
        createdAtUtc: _parseDate(j['createdAtUtc']),
      );
}

class StreakModel {
  final String? studentId;
  final int currentStreakDays;
  final int longestStreakDays;
  final String? lastActivityDateTr;
  final int freezeCount;
  final bool completedToday;
  final int weeklyXp;
  final int weeklySessions;
  final int weeklyGoal;

  const StreakModel({
    this.studentId,
    required this.currentStreakDays,
    required this.longestStreakDays,
    this.lastActivityDateTr,
    required this.freezeCount,
    required this.completedToday,
    required this.weeklyXp,
    required this.weeklySessions,
    required this.weeklyGoal,
  });

  factory StreakModel.fromJson(Map<String, dynamic> j) => StreakModel(
        studentId: j['studentId']?.toString(),
        currentStreakDays: _toInt(j['currentStreakDays']),
        longestStreakDays: _toInt(j['longestStreakDays']),
        lastActivityDateTr: j['lastActivityDateTr']?.toString(),
        freezeCount: _toInt(j['freezeCount']),
        completedToday: j['completedToday'] as bool? ?? false,
        weeklyXp: _toInt(j['weeklyXp']),
        weeklySessions: _toInt(j['weeklySessions']),
        weeklyGoal: _toInt(j['weeklyGoal'], 5),
      );
}

class ArenaParticipantModel {
  final String studentId;
  final String displayName;
  final int totalScore;
  final int correctCount;
  final int streak;
  final int rank;

  const ArenaParticipantModel({
    required this.studentId,
    required this.displayName,
    required this.totalScore,
    required this.correctCount,
    required this.streak,
    required this.rank,
  });

  factory ArenaParticipantModel.fromJson(Map<String, dynamic> j) =>
      ArenaParticipantModel(
        studentId: j['studentId']?.toString() ?? '',
        displayName: j['displayName']?.toString() ?? 'Öğrenci',
        totalScore: _toInt(j['totalScore']),
        correctCount: _toInt(j['correctCount']),
        streak: _toInt(j['streak']),
        rank: _toInt(j['rank']),
      );
}
