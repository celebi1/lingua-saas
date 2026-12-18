import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';
import 'engine/game_api.dart';
import 'game_webview_screen.dart';
import 'modes/game_play_screen.dart';

class GamesHomeScreen extends ConsumerStatefulWidget {
  const GamesHomeScreen({super.key});

  @override
  ConsumerState<GamesHomeScreen> createState() => _GamesHomeScreenState();
}

class _GamesHomeScreenState extends ConsumerState<GamesHomeScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<ClassModel> _classes = [];
  String? _selectedClassId;
  List<GameAssignmentModel> _assignments = [];
  LeaderboardModel? _leaderboard;
  StreakModel? _streak;
  Map<String, _ArcadeBest> _arcadeBests = {};
  final Map<String, String> _langCodeById = {};
  final Map<String, String> _levelNameById = {};
  bool _loading = true;
  bool _starting = false;
  String? _error;

  String _practiceLang = 'EN';
  String _practiceLevel = 'A1';
  int _practiceUnit = 1;

  static const _arcadeGames = [
    _ArcadeGameSpec(
      gameType: 'Runner3D',
      title: '3D Kelime Koşucusu',
      subtitle: 'Engelleri aş, doğru kelimeyi kap',
      badge: '3D',
      icon: Icons.directions_run_rounded,
      colors: [Color(0xFF0284C7), Color(0xFF2563EB)],
    ),
    _ArcadeGameSpec(
      gameType: 'Meteor3D',
      title: '3D Meteor Savunması',
      subtitle: 'Gelen meteorları çeviriyle vur',
      badge: '3D',
      icon: Icons.rocket_launch_rounded,
      colors: [Color(0xFF7C3AED), Color(0xFFC026D3)],
    ),
    _ArcadeGameSpec(
      gameType: 'BossBattle2D',
      title: 'Ünite Boss Savaşı',
      subtitle: 'Ünite sonu canavarını alt et',
      badge: '2D',
      icon: Icons.shield_rounded,
      colors: [Color(0xFFE11D48), Color(0xFFEA580C)],
    ),
    _ArcadeGameSpec(
      gameType: 'BubbleRush2D',
      title: 'Balon Patlatma',
      subtitle: 'Süre dolmadan doğru balonu patlat',
      badge: '2D',
      icon: Icons.bubble_chart_rounded,
      colors: [Color(0xFF059669), Color(0xFF0D9488)],
    ),
  ];

  static const _modes = [
    'Flashcards',
    'MatchBlitz',
    'SentenceBuilder',
    'Cloze',
    'Listening',
  ];

  static const _langs = ['EN', 'DE', 'FR', 'RU', 'AR', 'ES'];
  static const _levels = ['A1', 'A2', 'B1', 'B2', 'C1'];

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _loadClasses();
    _loadStreak();
    _loadArcadeBests();
  }

  Future<void> _loadArcadeBests() async {
    final isStudent = ref.read(authProvider).user?.isStudent ?? false;
    if (!isStudent) return;
    try {
      final res = await ref.read(dioProvider).get('/games/arcade-bests');
      if (!mounted) return;
      if (res.data is List) {
        final next = <String, _ArcadeBest>{};
        for (final item in res.data as List) {
          if (item is Map) {
            final best = _ArcadeBest.fromJson(Map<String, dynamic>.from(item));
            if (best.gameType.isNotEmpty) {
              next[best.gameType] = best;
            }
          }
        }
        setState(() => _arcadeBests = next);
      }
    } catch (_) {
      // Non-blocking: arcade bests are optional (e.g. 404 or offline).
    }
  }

  Future<void> _syncClassDefaults() async {
    final cls = _classes.where((c) => c.id == _selectedClassId).firstOrNull;
    if (cls == null) return;
    try {
      final dio = ref.read(dioProvider);
      String? lang;
      String? level;
      if (cls.languageId.isNotEmpty) {
        if (_langCodeById.isEmpty) {
          final res = await dio.get('/curriculum/languages');
          if (res.data is List) {
            for (final item in res.data as List) {
              if (item is Map) {
                final m =
                    LanguageModel.fromJson(Map<String, dynamic>.from(item));
                _langCodeById[m.id] = m.code.trim().toUpperCase();
              }
            }
          }
        }
        lang = _langCodeById[cls.languageId];
        if (cls.levelId != null && cls.levelId!.isNotEmpty) {
          if (!_levelNameById.containsKey(cls.levelId)) {
            final lRes = await dio
                .get('/curriculum/languages/${cls.languageId}/levels');
            if (lRes.data is List) {
              for (final item in lRes.data as List) {
                if (item is Map) {
                  final lv =
                      LevelModel.fromJson(Map<String, dynamic>.from(item));
                  _levelNameById[lv.id] = lv.name.trim().toUpperCase();
                }
              }
            }
          }
          level = _levelNameById[cls.levelId];
        }
      }
      if (!mounted) return;
      setState(() {
        if (lang != null && _langs.contains(lang)) {
          _practiceLang = lang;
        }
        if (level != null) {
          final matched =
              _levels.where((l) => level!.startsWith(l)).firstOrNull;
          if (matched != null) {
            _practiceLevel = matched;
          }
        }
      });
    } catch (_) {
      // Non-blocking: fall back to current practice defaults.
    }
  }

  Future<void> _loadStreak() async {
    final isStudent = ref.read(authProvider).user?.isStudent ?? false;
    if (!isStudent) return;
    try {
      final res = await ref.read(dioProvider).get('/streaks/mine');
      if (!mounted) return;
      if (res.data is Map) {
        setState(() {
          _streak = StreakModel.fromJson(
            Map<String, dynamic>.from(res.data as Map),
          );
        });
      }
    } catch (_) {
      // Non-blocking: streak card stays hidden if unavailable.
    }
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadClasses() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get('/classes');
      final list = (res.data as List)
          .map((e) => ClassModel.fromJson(e as Map<String, dynamic>))
          .toList();
      if (!mounted) return;
      _classes = list;
      _selectedClassId ??= list.isNotEmpty ? list.first.id : null;
      _syncClassDefaults();
      await _loadClassData();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadClassData() async {
    if (_selectedClassId == null) {
      setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(gameApiProvider);
      final results = await Future.wait([
        api.assignments(_selectedClassId!),
        api.leaderboard(_selectedClassId!),
      ]);
      if (!mounted) return;
      setState(() {
        _assignments = results[0] as List<GameAssignmentModel>;
        _leaderboard = results[1] as LeaderboardModel;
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

  Future<void> _openArcadeGame(_ArcadeGameSpec spec) async {
    final completed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => GameWebViewScreen(
          gameType: spec.gameType,
          title: spec.title,
          lang: _practiceLang,
          level: _practiceLevel,
          unit: _practiceUnit,
          classId: _selectedClassId,
        ),
      ),
    );
    if (completed == true && mounted) {
      _loadStreak();
      _loadClassData();
      _loadArcadeBests();
    }
  }

  Future<void> _startGame({
    required String mode,
    required String language,
    required String level,
    required int unitNo,
    String? assignmentId,
  }) async {
    if (_starting) return;
    setState(() => _starting = true);
    try {
      final session = await ref.read(gameApiProvider).startSession(
            mode: mode,
            language: language,
            level: level,
            unitNo: unitNo,
            classId: _selectedClassId,
            assignmentId: assignmentId,
          );
      if (!mounted) return;
      setState(() => _starting = false);
      final completed = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => GamePlayScreen(session: session)),
      );
      if (completed == true) {
        _loadClassData();
        _loadStreak();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _starting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(extractError(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Oyunlar'),
        actions: const [AppBarActions()],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Görevler & Oyna'),
            Tab(text: 'Liderlik'),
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
                decoration: const InputDecoration(
                  labelText: 'Sınıf',
                  isDense: true,
                ),
                items: _classes
                    .map((c) => DropdownMenuItem(
                          value: c.id,
                          child: Text(c.name),
                        ))
                    .toList(),
                onChanged: (v) {
                  setState(() => _selectedClassId = v);
                  _syncClassDefaults();
                  _loadClassData();
                },
              ),
            ),
          if (_starting) const LinearProgressIndicator(),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadClasses)
                    : TabBarView(
                        controller: _tabs,
                        children: [
                          _buildPlayTab(cs),
                          _buildLeaderboardTab(cs),
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlayTab(ColorScheme cs) {
    final isStudent = ref.watch(authProvider).user?.isStudent ?? false;
    return RefreshIndicator(
      onRefresh: () => Future.wait([
        _loadClassData(),
        _loadStreak(),
        _loadArcadeBests(),
      ]),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (isStudent && _streak != null) ...[
            _buildStreakCard(cs, _streak!),
            const SizedBox(height: 12),
          ],
          if (isStudent) ...[
            _buildLiveArenaBanner(),
            const SizedBox(height: 18),
            _buildArcadeSection(cs),
            const SizedBox(height: 18),
          ],
          Text(
            'Sınıf Görevleri',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (_assignments.isEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  'Aktif oyun görevi yok.',
                  style: TextStyle(color: cs.onSurfaceVariant),
                ),
              ),
            )
          else
            ..._assignments.map((a) {
              final done = a.myProgress?.completed ?? false;
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                a.title,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleSmall
                                    ?.copyWith(fontWeight: FontWeight.bold),
                              ),
                            ),
                            if (done)
                              const Chip(
                                label: Text('Tamamlandı'),
                                visualDensity: VisualDensity.compact,
                              ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${a.language} • ${a.level} • Ünite ${a.unitNo} • Hedef %${a.minSuccessPercent.toStringAsFixed(0)} • Son: ${fmtDate(a.dueAtUtc)}',
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: cs.onSurfaceVariant),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: a.modes.map((m) {
                            final mp = a.myProgress?.modes
                                .where((x) => x.mode == m)
                                .firstOrNull;
                            final passed = mp?.passed ?? false;
                            return ActionChip(
                              avatar: Icon(
                                passed
                                    ? Icons.check_circle_rounded
                                    : gameModeIcon(m),
                                size: 18,
                                color: passed ? Colors.green : cs.primary,
                              ),
                              label: Text(gameModeLabel(m)),
                              onPressed: () => _startGame(
                                mode: m,
                                language: a.language,
                                level: a.level,
                                unitNo: a.unitNo,
                                assignmentId: a.id,
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
          const SizedBox(height: 20),
          Text(
            'Hızlı Pratik',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: _practiceLang,
                  decoration:
                      const InputDecoration(labelText: 'Dil', isDense: true),
                  items: _langs
                      .map((l) => DropdownMenuItem(value: l, child: Text(l)))
                      .toList(),
                  onChanged: (v) => setState(() => _practiceLang = v ?? 'EN'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: _practiceLevel,
                  decoration:
                      const InputDecoration(labelText: 'Seviye', isDense: true),
                  items: _levels
                      .map((l) => DropdownMenuItem(value: l, child: Text(l)))
                      .toList(),
                  onChanged: (v) => setState(() => _practiceLevel = v ?? 'A1'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<int>(
                  value: _practiceUnit,
                  decoration:
                      const InputDecoration(labelText: 'Ünite', isDense: true),
                  items: List.generate(12, (i) => i + 1)
                      .map((u) => DropdownMenuItem(value: u, child: Text('$u')))
                      .toList(),
                  onChanged: (v) => setState(() => _practiceUnit = v ?? 1),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.55,
            children: _modes.map((m) {
              return Card(
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => _startGame(
                    mode: m,
                    language: _practiceLang,
                    level: _practiceLevel,
                    unitNo: _practiceUnit,
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(gameModeIcon(m), size: 30, color: cs.primary),
                        const SizedBox(height: 8),
                        Text(
                          gameModeLabel(m),
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .labelLarge
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    );
  }

  Widget _buildStreakCard(ColorScheme cs, StreakModel s) {
    final goal = s.weeklyGoal > 0 ? s.weeklyGoal : 1;
    final progress = (s.weeklySessions / goal).clamp(0.0, 1.0);
    final active = s.currentStreakDays > 0 || s.completedToday;

    return Card(
      color: const Color(0xFFFFF7ED),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.orange.withOpacity(0.35)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: (active ? Colors.orange : Colors.grey)
                        .withOpacity(0.18),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.local_fire_department_rounded,
                    size: 30,
                    color: active ? const Color(0xFFEA580C) : Colors.grey,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${s.currentStreakDays} Gün Seri',
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                              color: const Color(0xFF7C2D12),
                            ),
                      ),
                      Text(
                        'En uzun: ${s.longestStreakDays} gün${s.freezeCount > 0 ? ' • ${s.freezeCount} dondurma' : ''}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: Color(0xFF9A3412),
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: s.completedToday
                        ? const Color(0xFF059669).withOpacity(0.15)
                        : Colors.amber.withOpacity(0.25),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    s.completedToday ? 'Bugün tamam!' : 'Bugün 1 oyun oyna',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.bold,
                      color: s.completedToday
                          ? const Color(0xFF065F46)
                          : const Color(0xFF92400E),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Haftalık Hedef: ${s.weeklySessions} / ${s.weeklyGoal} oturum',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF7C2D12),
                  ),
                ),
                Text(
                  '${s.weeklyXp} XP',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFFD97706),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: progress,
                minHeight: 8,
                color: const Color(0xFFF97316),
                backgroundColor: Colors.orange.withOpacity(0.2),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLiveArenaBanner() {
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF4F46E5), Color(0xFF7C3AED)],
          begin: Alignment.centerLeft,
          end: Alignment.centerRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF4F46E5).withOpacity(0.25),
            blurRadius: 12,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () async {
            await context.push('/student/arena');
            _loadStreak();
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.18),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.bolt_rounded,
                    color: Colors.amberAccent,
                    size: 28,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Canlı Yarışmaya Katıl (PIN)',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Sınıfça anlık hız yarışmasına bağlan',
                        style: TextStyle(
                          color: Colors.white.withOpacity(0.86),
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
                const Icon(
                  Icons.arrow_forward_ios_rounded,
                  color: Colors.white,
                  size: 16,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildArcadeSection(ColorScheme cs) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                '2D & 3D Arcade Oyunlar',
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: cs.surfaceContainerHighest.withOpacity(0.7),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                '$_practiceLang • $_practiceLevel • Ü$_practiceUnit',
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      color: cs.onSurfaceVariant,
                      fontWeight: FontWeight.w600,
                    ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.08,
          children: _arcadeGames.map(_buildArcadeCard).toList(),
        ),
      ],
    );
  }

  Widget _buildArcadeCard(_ArcadeGameSpec spec) {
    final best = _arcadeBests[spec.gameType];
    final hasBest = best != null &&
        (best.bestScore > 0 || best.bestStars > 0 || best.playCount > 0);

    return Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: spec.colors,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: spec.colors.first.withOpacity(0.28),
            blurRadius: 10,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => _openArcadeGame(spec),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.2),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(spec.icon, color: Colors.white, size: 22),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.black.withOpacity(0.25),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: Colors.white.withOpacity(0.35),
                        ),
                      ),
                      child: Text(
                        spec.badge,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ),
                  ],
                ),
                const Spacer(),
                Text(
                  spec.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w800,
                    height: 1.15,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  spec.subtitle,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.86),
                    fontSize: 11,
                    height: 1.2,
                  ),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        hasBest
                            ? '⭐ ${best.bestStars}/3 • ${best.bestScore}'
                            : 'Oyna',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: Colors.white.withOpacity(0.95),
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Icon(
                      Icons.play_arrow_rounded,
                      color: Colors.white.withOpacity(0.9),
                      size: 16,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildLeaderboardTab(ColorScheme cs) {
    final entries = _leaderboard?.entries ?? const [];
    if (entries.isEmpty) {
      return const EmptyView(
        icon: Icons.leaderboard_outlined,
        title: 'Bu hafta henüz liderlik kaydı yok',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadClassData,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: entries.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, i) {
          final e = entries[i];
          final medal = switch (e.rank) {
            1 => '🥇',
            2 => '🥈',
            3 => '🥉',
            _ => '#${e.rank}',
          };
          return Card(
            color: e.isMe ? cs.primaryContainer.withOpacity(0.45) : null,
            child: ListTile(
              leading: SizedBox(
                width: 36,
                child: Center(
                  child: Text(
                    medal,
                    style: const TextStyle(
                        fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                ),
              ),
              title: Text(
                e.isMe ? '${e.fullName} (Sen)' : e.fullName,
                style: TextStyle(
                  fontWeight: e.isMe ? FontWeight.bold : FontWeight.w500,
                ),
              ),
              subtitle: Text('${e.sessions} oturum'),
              trailing: Chip(
                label: Text('${e.xp} XP'),
                visualDensity: VisualDensity.compact,
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ArcadeGameSpec {
  final String gameType;
  final String title;
  final String subtitle;
  final String badge;
  final IconData icon;
  final List<Color> colors;

  const _ArcadeGameSpec({
    required this.gameType,
    required this.title,
    required this.subtitle,
    required this.badge,
    required this.icon,
    required this.colors,
  });
}

class _ArcadeBest {
  final String gameType;
  final int bestScore;
  final int bestStars;
  final int playCount;

  const _ArcadeBest({
    required this.gameType,
    required this.bestScore,
    required this.bestStars,
    required this.playCount,
  });

  factory _ArcadeBest.fromJson(Map<String, dynamic> j) => _ArcadeBest(
        gameType: (j['gameType'] ?? j['mode'] ?? '').toString(),
        bestScore: _asInt(j['bestScore']),
        bestStars: _asInt(j['bestStars']),
        playCount: _asInt(j['playCount']),
      );

  static int _asInt(Object? v) {
    if (v is int) return v;
    if (v is num) return v.toInt();
    return int.tryParse(v?.toString() ?? '') ?? 0;
  }
}
