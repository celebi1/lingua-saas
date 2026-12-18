import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/pdf_helper.dart';
import '../../core/widgets.dart';

class ExamsScreen extends ConsumerStatefulWidget {
  const ExamsScreen({super.key});

  @override
  ConsumerState<ExamsScreen> createState() => _ExamsScreenState();
}

class _ExamsScreenState extends ConsumerState<ExamsScreen> {
  List<StudentModel> _children = [];
  String? _selectedChildId;

  List<ClassModel> _classes = [];
  String? _selectedClassId;

  List<ExamSummaryModel> _exams = [];
  bool _loading = true;
  bool _downloadingReport = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadInitial();
  }

  Future<void> _loadInitial() async {
    final user = ref.read(authProvider).user;
    if (user == null) return;

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      if (user.isParent) {
        final res = await dio.get('/users/my-children');
        _children = (res.data as List)
            .map((e) => StudentModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _selectedChildId ??= _children.firstOrNull?.id;
      } else if (user.isTeacher) {
        final res = await dio.get('/classes');
        _classes = (res.data as List)
            .map((e) => ClassModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _selectedClassId ??= _classes.firstOrNull?.id;
      }
      await _loadExams();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadExams() async {
    final user = ref.read(authProvider).user;
    if (user == null) return;

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      List<ExamSummaryModel> list = [];
      if (user.isStudent) {
        final res = await dio.get('/exams/students/${user.id}');
        list = (res.data as List)
            .map((e) =>
                ExamSummaryModel.fromStudentJson(e as Map<String, dynamic>))
            .toList();
      } else if (user.isParent && _selectedChildId != null) {
        final res = await dio.get('/exams/students/$_selectedChildId');
        list = (res.data as List)
            .map((e) =>
                ExamSummaryModel.fromStudentJson(e as Map<String, dynamic>))
            .toList();
      } else if (user.isTeacher && _selectedClassId != null) {
        final res = await dio.get('/classes/$_selectedClassId/exams');
        list = (res.data as List)
            .map((e) =>
                ExamSummaryModel.fromClassJson(e as Map<String, dynamic>))
            .toList();
      }
      if (!mounted) return;
      setState(() {
        _exams = list;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _openAnalytics(String examId, String studentId) async {
    try {
      final res = await ref
          .read(dioProvider)
          .get('/exams/$examId/students/$studentId/analytics');
      final analytics =
          ExamAnalyticsModel.fromJson(res.data as Map<String, dynamic>);
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
            builder: (_) => ExamAnalyticsScreen(analytics: analytics)),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _openSolve(String examId) async {
    try {
      final res = await ref.read(dioProvider).get('/exams/$examId');
      final exam = ExamModel.fromJson(res.data as Map<String, dynamic>);
      if (!mounted) return;
      final submitted = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => ExamSolveScreen(exam: exam)),
      );
      if (submitted == true) _loadExams();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _downloadReportCard(String studentId, String studentName) async {
    if (_downloadingReport) return;
    setState(() => _downloadingReport = true);
    try {
      await downloadAndSharePdf(
        context: context,
        dio: ref.read(dioProvider),
        path: '/reports/students/$studentId/report-card.pdf',
        fileName: 'gelisim_karnesi_$studentName.pdf',
        shareText: '$studentName - Gelişim Karnesi',
      );
    } finally {
      if (mounted) setState(() => _downloadingReport = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final cs = Theme.of(context).colorScheme;
    final reportStudentId =
        user?.isStudent == true ? user!.id : (user?.isParent == true ? _selectedChildId : null);
    final reportStudentName = user?.isStudent == true
        ? user!.fullName
        : _children
                .where((c) => c.id == _selectedChildId)
                .map((c) => c.fullName)
                .firstOrNull ??
            '';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Sınavlar'),
        actions: const [AppBarActions()],
      ),
      body: Column(
        children: [
          if (user?.isParent == true && _children.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<String>(
                value: _selectedChildId,
                decoration:
                    const InputDecoration(labelText: 'Öğrenci', isDense: true),
                items: _children
                    .map((c) =>
                        DropdownMenuItem(value: c.id, child: Text(c.fullName)))
                    .toList(),
                onChanged: (v) {
                  setState(() => _selectedChildId = v);
                  _loadExams();
                },
              ),
            ),
          if (reportStudentId != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
              child: SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: _downloadingReport
                      ? null
                      : () => _downloadReportCard(
                            reportStudentId,
                            reportStudentName,
                          ),
                  icon: _downloadingReport
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.picture_as_pdf_rounded, size: 18),
                  label: const Text('PDF Karne İndir'),
                ),
              ),
            ),
          if (user?.isTeacher == true && _classes.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<String>(
                value: _selectedClassId,
                decoration:
                    const InputDecoration(labelText: 'Sınıf', isDense: true),
                items: _classes
                    .map((c) =>
                        DropdownMenuItem(value: c.id, child: Text(c.name)))
                    .toList(),
                onChanged: (v) {
                  setState(() => _selectedClassId = v);
                  _loadExams();
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadInitial)
                    : _exams.isEmpty
                        ? const EmptyView(
                            icon: Icons.assignment_outlined,
                            title: 'Sınav bulunamadı',
                          )
                        : RefreshIndicator(
                            onRefresh: _loadExams,
                            child: ListView.separated(
                              padding: const EdgeInsets.all(16),
                              itemCount: _exams.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 10),
                              itemBuilder: (_, i) {
                                final ex = _exams[i];
                                if (user?.isTeacher == true) {
                                  return Card(
                                    child: ListTile(
                                      title: Text(ex.title,
                                          style: const TextStyle(
                                              fontWeight: FontWeight.w600)),
                                      subtitle: Text(
                                        '${ex.questionCount} soru • Bitiş: ${fmtDate(ex.endsAtUtc, includeTime: true)}',
                                      ),
                                      trailing: Chip(
                                        label: Text(
                                            ex.isPublished ? 'Yayında' : 'Taslak'),
                                        backgroundColor: ex.isPublished
                                            ? Colors.green.withOpacity(0.15)
                                            : cs.surfaceContainerHighest,
                                        visualDensity: VisualDensity.compact,
                                      ),
                                    ),
                                  );
                                }
                                final studentId = user?.isStudent == true
                                    ? user!.id
                                    : _selectedChildId;
                                return Card(
                                  child: ListTile(
                                    title: Text(ex.title,
                                        style: const TextStyle(
                                            fontWeight: FontWeight.w600)),
                                    subtitle: Text(
                                      '${ex.className ?? ''} • Son: ${fmtDate(ex.endsAtUtc, includeTime: true)}',
                                    ),
                                    trailing: ex.isSubmitted
                                        ? Chip(
                                            label: Text(
                                                '%${(ex.percent ?? 0).toStringAsFixed(0)}'),
                                            backgroundColor: cs.primaryContainer,
                                            visualDensity: VisualDensity.compact,
                                          )
                                        : user?.isStudent == true
                                            ? const FilledButton.tonal(
                                                onPressed: null,
                                                child: Text('Çöz'),
                                              )
                                            : const Chip(
                                                label: Text('Girmedi'),
                                                visualDensity:
                                                    VisualDensity.compact,
                                              ),
                                    onTap: () {
                                      if (ex.isSubmitted && studentId != null) {
                                        _openAnalytics(ex.id, studentId);
                                      } else if (!ex.isSubmitted &&
                                          user?.isStudent == true) {
                                        _openSolve(ex.id);
                                      }
                                    },
                                  ),
                                );
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class ExamSolveScreen extends ConsumerStatefulWidget {
  final ExamModel exam;

  const ExamSolveScreen({super.key, required this.exam});

  @override
  ConsumerState<ExamSolveScreen> createState() => _ExamSolveScreenState();
}

class _ExamSolveScreenState extends ConsumerState<ExamSolveScreen> {
  int _index = 0;
  final Map<String, String> _answers = {};
  bool _submitting = false;

  Future<void> _submit() async {
    final unanswered = widget.exam.questions.length - _answers.length;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sınavı Bitir'),
        content: Text(
          unanswered > 0
              ? '$unanswered boş sorunuz var. Yine de göndermek istiyor musunuz?'
              : 'Tüm soruları yanıtladınız. Sınavı göndermek istiyor musunuz?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Vazgeç'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Gönder'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _submitting = true);
    try {
      final payload = widget.exam.questions
          .map((q) => {
                'questionId': q.id,
                'selectedOptionKey': _answers[q.id],
              })
          .toList();
      final res = await ref.read(dioProvider).post(
        '/exams/${widget.exam.id}/submit',
        data: {'answers': payload},
      );
      final analytics =
          ExamAnalyticsModel.fromJson(res.data as Map<String, dynamic>);
      if (!mounted) return;
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => ExamAnalyticsScreen(analytics: analytics),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final questions = widget.exam.questions;
    if (questions.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.exam.title)),
        body: const EmptyView(title: 'Bu sınavda soru yok'),
      );
    }

    final q = questions[_index];
    final cs = Theme.of(context).colorScheme;
    final selected = _answers[q.id];
    final imgUrl = mediaUrl(q.imageUrl);
    final keys = q.options.isNotEmpty
        ? q.options.map((o) => o.key).toList()
        : List.generate(
            q.optionCount.clamp(2, 5),
            (i) => String.fromCharCode(65 + i),
          );

    return Scaffold(
      appBar: AppBar(
        title: Text('${widget.exam.title} (${_index + 1}/${questions.length})'),
      ),
      body: SafeArea(
        child: Column(
          children: [
            LinearProgressIndicator(value: (_index + 1) / questions.length),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      Chip(
                        label: Text('Soru ${q.orderNo}'),
                        visualDensity: VisualDensity.compact,
                      ),
                      const SizedBox(width: 8),
                      Chip(
                        label: Text('${q.points.toStringAsFixed(0)} puan'),
                        visualDensity: VisualDensity.compact,
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (imgUrl != null)
                    Card(
                      clipBehavior: Clip.antiAlias,
                      child: SizedBox(
                        height: 280,
                        child: InteractiveViewer(
                          minScale: 1,
                          maxScale: 4,
                          child: CachedNetworkImage(
                            imageUrl: imgUrl,
                            fit: BoxFit.contain,
                            placeholder: (_, __) => const Center(
                                child: CircularProgressIndicator()),
                            errorWidget: (_, __, ___) => const Center(
                              child: Icon(Icons.broken_image_outlined, size: 42),
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (q.text != null && q.text!.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(
                          q.text!,
                          style: Theme.of(context)
                              .textTheme
                              .titleMedium
                              ?.copyWith(height: 1.45),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  if (q.options.any((o) => o.text != null && o.text!.isNotEmpty))
                    ...q.options.map((opt) {
                      final isSel = selected == opt.key;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            backgroundColor:
                                isSel ? cs.primaryContainer : null,
                            side: BorderSide(
                              color: isSel ? cs.primary : cs.outlineVariant,
                              width: isSel ? 2 : 1,
                            ),
                            padding: const EdgeInsets.all(14),
                            alignment: Alignment.centerLeft,
                          ),
                          onPressed: () {
                            setState(() => _answers[q.id] = opt.key);
                          },
                          child: Text('${opt.key}) ${opt.text ?? ''}'),
                        ),
                      );
                    })
                  else
                    Wrap(
                      alignment: WrapAlignment.center,
                      spacing: 12,
                      runSpacing: 12,
                      children: keys.map((k) {
                        final isSel = selected == k;
                        return InkWell(
                          borderRadius: BorderRadius.circular(28),
                          onTap: () => setState(() => _answers[q.id] = k),
                          child: Container(
                            width: 54,
                            height: 54,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isSel
                                  ? cs.primary
                                  : cs.surfaceContainerHighest,
                              border: Border.all(
                                color: isSel ? cs.primary : cs.outline,
                                width: 1.5,
                              ),
                            ),
                            child: Center(
                              child: Text(
                                k,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleMedium
                                    ?.copyWith(
                                      fontWeight: FontWeight.bold,
                                      color: isSel
                                          ? cs.onPrimary
                                          : cs.onSurface,
                                    ),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  OutlinedButton(
                    onPressed:
                        _index > 0 ? () => setState(() => _index--) : null,
                    child: const Text('Önceki'),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: _index + 1 < questions.length
                        ? FilledButton(
                            onPressed: () => setState(() => _index++),
                            child: const Text('Sonraki'),
                          )
                        : FilledButton(
                            onPressed: _submitting ? null : _submit,
                            child: _submitting
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                        strokeWidth: 2),
                                  )
                                : const Text('Sınavı Bitir'),
                          ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class ExamAnalyticsScreen extends StatelessWidget {
  final ExamAnalyticsModel analytics;

  const ExamAnalyticsScreen({super.key, required this.analytics});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final a = analytics;

    return Scaffold(
      appBar: AppBar(title: Text(a.examTitle)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: cs.primaryContainer.withOpacity(0.5),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  Text(
                    '%${a.percent.toStringAsFixed(1)}',
                    style: Theme.of(context)
                        .textTheme
                        .displaySmall
                        ?.copyWith(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${a.score.toStringAsFixed(1)} / ${a.maxScore.toStringAsFixed(1)} puan',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    children: [
                      Chip(label: Text('Doğru: ${a.correct}')),
                      Chip(label: Text('Yanlış: ${a.wrong}')),
                      Chip(label: Text('Boş: ${a.unanswered}')),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (a.units.isNotEmpty) ...[
            const SizedBox(height: 20),
            Text(
              'Ünite Bazlı Başarı',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            ...a.units.map((u) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                u.unitTitle,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w600),
                              ),
                            ),
                            Text(
                              '%${u.successPercent.toStringAsFixed(0)}',
                              style:
                                  const TextStyle(fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: (u.successPercent / 100).clamp(0.0, 1.0),
                            minHeight: 8,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Doğru: ${u.correct}  •  Yanlış: ${u.wrong}  •  Boş: ${u.unanswered}',
                          style: TextStyle(
                              color: cs.onSurfaceVariant, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
          ],
          if (a.questions.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text(
              'Cevap Anahtarı',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: a.questions.map((q) {
                final color = q.selectedOptionKey == null
                    ? cs.outline
                    : q.isCorrect
                        ? Colors.green
                        : cs.error;
                return Chip(
                  avatar: Icon(
                    q.isCorrect
                        ? Icons.check_rounded
                        : q.selectedOptionKey == null
                            ? Icons.remove_rounded
                            : Icons.close_rounded,
                    size: 16,
                    color: color,
                  ),
                  label: Text(
                    '${q.orderNo}: ${q.selectedOptionKey ?? '-'} (${q.correctOptionKey})',
                  ),
                );
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }
}
