import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

class CurriculumScreen extends ConsumerStatefulWidget {
  const CurriculumScreen({super.key});

  @override
  ConsumerState<CurriculumScreen> createState() => _CurriculumScreenState();
}

class _CurriculumScreenState extends ConsumerState<CurriculumScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<ClassModel> _classes = [];
  String? _selectedClassId;

  List<LanguageModel> _languages = [];
  List<UnitModel> _units = [];
  final Map<String, List<LessonPageModel>> _pagesByUnit = {};
  List<HomeworkModel> _homeworks = [];

  String? _currentLangCode;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _loadInitial();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadInitial() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      final results = await Future.wait([
        dio.get('/classes'),
        dio.get('/curriculum/languages'),
      ]);
      _classes = (results[0].data as List)
          .map((e) => ClassModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _languages = (results[1].data as List)
          .map((e) => LanguageModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _selectedClassId ??= _classes.isNotEmpty ? _classes.first.id : null;
      await _loadClassCurriculum();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadClassCurriculum() async {
    final cls = _classes.where((c) => c.id == _selectedClassId).firstOrNull;
    if (cls == null) {
      setState(() {
        _units = [];
        _pagesByUnit.clear();
        _homeworks = [];
        _loading = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final dio = ref.read(dioProvider);
      _currentLangCode = _languages
          .where((l) => l.id == cls.languageId)
          .map((l) => l.code)
          .firstOrNull;

      String? levelId = cls.levelId;
      if (levelId == null) {
        final lvRes =
            await dio.get('/curriculum/languages/${cls.languageId}/levels');
        final levels = (lvRes.data as List)
            .map((e) => LevelModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo));
        levelId = levels.firstOrNull?.id;
      }

      List<UnitModel> units = [];
      if (levelId != null) {
        final uRes = await dio.get('/curriculum/levels/$levelId/units');
        units = (uRes.data as List)
            .map((e) => UnitModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.orderNo.compareTo(b.orderNo));
      }

      final pageFutures = units.map((u) async {
        final pRes = await dio.get('/curriculum/units/${u.id}/pages');
        final pages = (pRes.data as List)
            .map((e) => LessonPageModel.fromJson(e as Map<String, dynamic>))
            .toList()
          ..sort((a, b) => a.pageNo.compareTo(b.pageNo));
        return MapEntry(u.id, pages);
      });

      final hwRes = await dio.get('/classes/${cls.id}/homework');
      final homeworks = (hwRes.data as List)
          .map((e) => HomeworkModel.fromJson(e as Map<String, dynamic>))
          .toList();

      final entries = await Future.wait(pageFutures);
      if (!mounted) return;
      setState(() {
        _units = units;
        _pagesByUnit
          ..clear()
          ..addEntries(entries);
        _homeworks = homeworks;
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

  Future<void> _openSubmitDialog(HomeworkModel hw) async {
    final contentCtrl =
        TextEditingController(text: hw.mySubmission?.content ?? '');
    final attachCtrl =
        TextEditingController(text: hw.mySubmission?.attachmentUrl ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(hw.title),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (hw.description.isNotEmpty) ...[
                Text(hw.description),
                const SizedBox(height: 12),
              ],
              TextField(
                controller: contentCtrl,
                maxLines: 5,
                decoration: const InputDecoration(
                  labelText: 'Cevabınız',
                  alignLabelWithHint: true,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: attachCtrl,
                decoration: const InputDecoration(
                  labelText: 'Ek bağlantı (isteğe bağlı)',
                ),
              ),
            ],
          ),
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
    final body = contentCtrl.text.trim();
    if (body.isEmpty) return;

    try {
      await ref.read(dioProvider).post(
        '/homework/${hw.id}/submit',
        data: {
          'content': body,
          if (attachCtrl.text.trim().isNotEmpty)
            'attachmentUrl': attachCtrl.text.trim(),
        },
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Ödev gönderildi.')),
      );
      _loadClassCurriculum();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(extractError(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final isStudent = user?.isStudent ?? false;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Dersler'),
        actions: const [AppBarActions()],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Ön Çalışma'),
            Tab(text: 'Ödevler'),
          ],
        ),
      ),
      body: Column(
        children: [
          if (_classes.isNotEmpty)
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
                  _loadClassCurriculum();
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadInitial)
                    : TabBarView(
                        controller: _tabs,
                        children: [
                          _buildUnitsTab(isStudent),
                          _buildHomeworkTab(isStudent),
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildUnitsTab(bool isStudent) {
    if (_units.isEmpty) {
      return const EmptyView(
        icon: Icons.menu_book_outlined,
        title: 'Bu sınıf için ünite bulunamadı',
      );
    }
    final cs = Theme.of(context).colorScheme;
    return RefreshIndicator(
      onRefresh: _loadClassCurriculum,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _units.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, i) {
          final unit = _units[i];
          final pages = _pagesByUnit[unit.id] ?? const [];
          return Card(
            clipBehavior: Clip.antiAlias,
            child: ExpansionTile(
              initiallyExpanded: i == 0,
              title: Text(
                'Ünite ${unit.orderNo}: ${unit.title}',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text('${pages.length} sayfa'),
              children: pages.map((p) {
                return ListTile(
                  leading: Icon(
                    p.isCompletedByMe
                        ? Icons.check_circle_rounded
                        : Icons.article_outlined,
                    color: p.isCompletedByMe ? Colors.green : cs.primary,
                  ),
                  title: Text('${p.pageNo}. ${p.title}'),
                  subtitle: p.isPreClassRequired
                      ? const Text('Ders öncesi zorunlu')
                      : null,
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () async {
                    final changed = await Navigator.of(context).push<bool>(
                      MaterialPageRoute(
                        builder: (_) => LessonPageReaderScreen(
                          page: p,
                          langCode: _currentLangCode,
                          canComplete: isStudent,
                        ),
                      ),
                    );
                    if (changed == true) _loadClassCurriculum();
                  },
                );
              }).toList(),
            ),
          );
        },
      ),
    );
  }

  Widget _buildHomeworkTab(bool isStudent) {
    if (_homeworks.isEmpty) {
      return const EmptyView(
        icon: Icons.assignment_turned_in_outlined,
        title: 'Henüz ödev yok',
      );
    }
    final cs = Theme.of(context).colorScheme;
    return RefreshIndicator(
      onRefresh: _loadClassCurriculum,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _homeworks.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, i) {
          final hw = _homeworks[i];
          final sub = hw.mySubmission;
          return Card(
            child: ListTile(
              title: Text(
                hw.title,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (hw.description.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      hw.description,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                  const SizedBox(height: 4),
                  Text(
                    'Son teslim: ${fmtDate(hw.dueAtUtc, includeTime: true)} • Max ${hw.maxScore.toStringAsFixed(0)} puan',
                    style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
                  ),
                ],
              ),
              trailing: isStudent
                  ? Chip(
                      label: Text(
                        sub == null
                            ? 'Bekliyor'
                            : sub.score != null
                                ? '${sub.score!.toStringAsFixed(0)}/${hw.maxScore.toStringAsFixed(0)}'
                                : 'Gönderildi',
                      ),
                      visualDensity: VisualDensity.compact,
                    )
                  : null,
              onTap: isStudent ? () => _openSubmitDialog(hw) : null,
            ),
          );
        },
      ),
    );
  }
}

class LessonPageReaderScreen extends ConsumerStatefulWidget {
  final LessonPageModel page;
  final String? langCode;
  final bool canComplete;

  const LessonPageReaderScreen({
    super.key,
    required this.page,
    this.langCode,
    required this.canComplete,
  });

  @override
  ConsumerState<LessonPageReaderScreen> createState() =>
      _LessonPageReaderScreenState();
}

class _LessonPageReaderScreenState
    extends ConsumerState<LessonPageReaderScreen> {
  late LessonPageModel _page;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _page = widget.page;
  }

  Future<void> _complete() async {
    setState(() => _saving = true);
    try {
      await ref.read(dioProvider).post('/curriculum/pages/${_page.id}/complete');
      if (!mounted) return;
      setState(() {
        _page = _page.copyWith(isCompletedByMe: true);
        _saving = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Sayfa tamamlandı olarak işaretlendi.')),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(extractError(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return PopScope(
      canPop: false,
      onPopInvoked: (didPop) {
        if (!didPop) {
          Navigator.of(context)
              .pop(_page.isCompletedByMe != widget.page.isCompletedByMe);
        }
      },
      child: Scaffold(
        appBar: AppBar(title: Text('${_page.pageNo}. ${_page.title}')),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            AudioPlayButton(
              url: _page.audioUrl,
              ttsText: '${_page.title}. ${_page.contentMarkdown}',
              lang: widget.langCode,
              label: 'Ders Sesini Dinle',
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: SelectableText(
                  _page.contentMarkdown.isEmpty
                      ? 'İçerik bulunmuyor.'
                      : _page.contentMarkdown,
                  style: Theme.of(context)
                      .textTheme
                      .bodyLarge
                      ?.copyWith(height: 1.55),
                ),
              ),
            ),
            if (_page.exampleSentences.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(
                'Örnek Cümleler',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              ..._page.exampleSentences.map((s) {
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Card(
                    color: cs.surfaceContainerLow,
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: DirectionalLanguageText(
                        s,
                        lang: widget.langCode,
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ),
                  ),
                );
              }),
            ],
            if (widget.canComplete) ...[
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed:
                    (_page.isCompletedByMe || _saving) ? null : _complete,
                icon: Icon(_page.isCompletedByMe
                    ? Icons.check_circle_rounded
                    : Icons.done_all_rounded),
                label: Text(_page.isCompletedByMe
                    ? 'Tamamlandı'
                    : _saving
                        ? 'Kaydediliyor...'
                        : 'Tamamladım'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
