import 'dart:math';

import 'package:dio/dio.dart';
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

  final Random _rng = Random();
  String _practiceLang = 'EN';
  String _practiceLevel = 'A1';
  int? _selectedUnit;

  _CatalogFilters? _catalogFilters;
  bool _loadingCatalog = false;
  int _catalogReqId = 0;

  String _myLevel = 'A1';
  String _difficulty = 'Normal';
  String? _placementCompletedAtUtc;
  bool _savingProfile = false;
  int _profileReqId = 0;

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
      gameType: 'Tower3D',
      title: '3D Kelime Kulesi',
      subtitle: 'Doğru cevaplarla kuleni yükselt',
      badge: '3D',
      icon: Icons.apartment_rounded,
      colors: [Color(0xFFD97706), Color(0xFFF59E0B)],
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
    _ArcadeGameSpec(
      gameType: 'SentenceBridge2D',
      title: 'Cümle Köprüsü',
      subtitle: 'Parçaları birleştir, köprüyü kur',
      badge: '2D',
      icon: Icons.route_rounded,
      colors: [Color(0xFF0891B2), Color(0xFF0284C7)],
    ),
    _ArcadeGameSpec(
      gameType: 'SpellingBlitz2D',
      title: 'Harf Fırtınası',
      subtitle: 'Harfleri hızla doğru sıraya diz',
      badge: '2D',
      icon: Icons.spellcheck_rounded,
      colors: [Color(0xFF4F46E5), Color(0xFF7C3AED)],
    ),
    _ArcadeGameSpec(
      gameType: 'MemoryFlip2D',
      title: 'Hafıza Kartları',
      subtitle: 'Eşleşen kelime çiftlerini bul',
      badge: '2D',
      icon: Icons.grid_view_rounded,
      colors: [Color(0xFFDB2777), Color(0xFFE11D48)],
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
  static const _allLevels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  static const _fallbackLevels = ['A1', 'A2', 'B1', 'B2', 'C1'];
  static const _difficultyOptions = [
    ('Easy', 'Rahat'),
    ('Normal', 'Standart'),
    ('Hard', 'Uzman'),
  ];

  List<_CatalogLevel> get _catalogLevels => _catalogFilters?.levels ?? const [];

  List<String> get _levelOptions => _catalogLevels.isNotEmpty
      ? _catalogLevels.map((l) => l.level).toList()
      : _fallbackLevels;

  String get _effectiveLevel {
    final opts = _levelOptions;
    if (opts.contains(_practiceLevel)) return _practiceLevel;
    return opts.isNotEmpty ? opts.first : 'A1';
  }

  List<_CatalogUnit> get _availableUnits {
    final entry =
        _catalogLevels.where((l) => l.level == _effectiveLevel).firstOrNull;
    return entry?.units ?? const [];
  }

  int? get _effectiveUnit {
    if (_selectedUnit == null) return null;
    if (_availableUnits.any((u) => u.unitNo == _selectedUnit)) {
      return _selectedUnit;
    }
    return null;
  }

  String _unitSummaryLabel() {
    final u = _effectiveUnit;
    return u == null ? 'Tüm Üniteler' : 'Ü$u';
  }

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _loadClasses();
    _loadStreak();
    _loadArcadeBests();
  }

  Future<void> _loadCatalogFilters(
    String lang, {
    String? preferredLevel,
    bool autoSelectFirstLevel = false,
  }) async {
    final reqId = ++_catalogReqId;
    if (mounted) {
      setState(() => _loadingCatalog = true);
    }
    try {
      final res = await ref.read(dioProvider).get(
        '/games/catalog-filters',
        queryParameters: {'languageCode': lang},
      );
      if (!mounted || reqId != _catalogReqId) return;
      if (res.data is Map) {
        final filters =
            _CatalogFilters.fromJson(Map<String, dynamic>.from(res.data as Map));
        setState(() {
          _catalogFilters = filters;
          _loadingCatalog = false;
          if (filters.levels.isNotEmpty) {
            final levelCodes = filters.levels.map((l) => l.level).toList();
            if (preferredLevel != null && levelCodes.contains(preferredLevel)) {
              _practiceLevel = preferredLevel;
            } else if (autoSelectFirstLevel) {
              _practiceLevel = levelCodes.first;
            } else if (!levelCodes.contains(_practiceLevel)) {
              _practiceLevel = (filters.defaultLevel != null &&
                      levelCodes.contains(filters.defaultLevel))
                  ? filters.defaultLevel!
                  : levelCodes.first;
            }
            final units = _availableUnits;
            if (_selectedUnit != null &&
                !units.any((u) => u.unitNo == _selectedUnit)) {
              _selectedUnit = null;
            }
          } else {
            _selectedUnit = null;
          }
        });
      } else {
        setState(() => _loadingCatalog = false);
      }
    } catch (_) {
      if (!mounted || reqId != _catalogReqId) return;
      setState(() => _loadingCatalog = false);
    }
  }

  Future<void> _loadMyProfile(String lang) async {
    final isStudent = ref.read(authProvider).user?.isStudent ?? false;
    if (!isStudent) return;
    final reqId = ++_profileReqId;
    try {
      final res = await ref.read(dioProvider).get(
        '/games/my-profile',
        queryParameters: {'languageCode': lang},
      );
      if (!mounted || reqId != _profileReqId) return;
      if (res.data is Map) {
        final profile =
            _MyGameProfile.fromJson(Map<String, dynamic>.from(res.data as Map));
        setState(() {
          if (profile.currentLevel.isNotEmpty) {
            _myLevel = profile.currentLevel;
          }
          if (_difficultyOptions.any((d) => d.$1 == profile.preferredDifficulty)) {
            _difficulty = profile.preferredDifficulty;
          }
          _placementCompletedAtUtc = profile.placementCompletedAtUtc;
        });
      }
    } catch (_) {
      // Non-blocking: keep local defaults if profile endpoint is unavailable.
    }
  }

  Future<void> _updateDifficulty(String difficulty) async {
    if (_savingProfile || difficulty == _difficulty) return;
    final prev = _difficulty;
    setState(() {
      _difficulty = difficulty;
      _savingProfile = true;
    });
    try {
      final res = await ref.read(dioProvider).put(
        '/games/my-profile',
        data: {
          'languageCode': _practiceLang,
          'currentLevel': _myLevel,
          'preferredDifficulty': difficulty,
        },
      );
      if (!mounted) return;
      if (res.data is Map) {
        final profile =
            _MyGameProfile.fromJson(Map<String, dynamic>.from(res.data as Map));
        setState(() {
          if (profile.currentLevel.isNotEmpty) _myLevel = profile.currentLevel;
          if (_difficultyOptions.any((d) => d.$1 == profile.preferredDifficulty)) {
            _difficulty = profile.preferredDifficulty;
          }
          _placementCompletedAtUtc = profile.placementCompletedAtUtc;
          _savingProfile = false;
        });
      } else {
        setState(() => _savingProfile = false);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _difficulty = prev;
        _savingProfile = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(extractError(e))),
      );
    }
  }

  void _onLanguageChanged(String? newLang) {
    final next = newLang ?? 'EN';
    if (next == _practiceLang) return;
    setState(() {
      _practiceLang = next;
      _selectedUnit = null;
      _catalogFilters = null;
    });
    _loadCatalogFilters(next, autoSelectFirstLevel: true);
    _loadMyProfile(next);
  }

  void _onLevelChanged(String? newLevel) {
    final next = newLevel ?? _effectiveLevel;
    if (next == _practiceLevel) return;
    setState(() {
      _practiceLevel = next;
      _selectedUnit = null;
    });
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
    if (cls == null) {
      await Future.wait([
        _loadCatalogFilters(_practiceLang),
        _loadMyProfile(_practiceLang),
      ]);
      return;
    }
    String nextLang = _practiceLang;
    String? matchedLevel;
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
      if (lang != null && _langs.contains(lang)) {
        nextLang = lang;
      }
      if (level != null) {
        matchedLevel =
            _allLevels.where((l) => level!.startsWith(l)).firstOrNull;
      }
      setState(() {
        _practiceLang = nextLang;
        if (matchedLevel != null) {
          _practiceLevel = matchedLevel;
        }
        _selectedUnit = null;
      });
    } catch (_) {
      // Non-blocking: fall back to current practice defaults.
    }
    if (!mounted) return;
    await Future.wait([
      _loadCatalogFilters(
        nextLang,
        preferredLevel: matchedLevel,
        autoSelectFirstLevel: matchedLevel == null,
      ),
      _loadMyProfile(nextLang),
    ]);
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

  Future<void> _openArcadeGame(
    _ArcadeGameSpec spec, {
    bool personalized = false,
  }) async {
    final completed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => GameWebViewScreen(
          gameType: spec.gameType,
          title: spec.title,
          lang: _practiceLang,
          level: personalized ? _myLevel : _effectiveLevel,
          unit: personalized ? null : _effectiveUnit,
          difficulty: _difficulty,
          personalized: personalized,
          classId: _selectedClassId,
        ),
      ),
    );
    if (completed == true && mounted) {
      _loadStreak();
      _loadClassData();
      _loadArcadeBests();
      if (personalized) {
        _loadMyProfile(_practiceLang);
      }
    }
  }

  Future<void> _openPersonalizedGame() async {
    final spec = _arcadeGames[_rng.nextInt(_arcadeGames.length)];
    await _openArcadeGame(spec, personalized: true);
  }

  Future<void> _openLevelDialog() async {
    final dio = ref.read(dioProvider);
    final updated = await showDialog<_MyGameProfile>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _LevelAndPlacementDialog(
        dio: dio,
        languageCode: _practiceLang,
        initialLevel: _myLevel,
        currentDifficulty: _difficulty,
      ),
    );
    if (updated != null && mounted) {
      setState(() {
        if (updated.currentLevel.isNotEmpty) {
          _myLevel = updated.currentLevel;
        }
        if (_difficultyOptions.any((d) => d.$1 == updated.preferredDifficulty)) {
          _difficulty = updated.preferredDifficulty;
        }
        _placementCompletedAtUtc =
            updated.placementCompletedAtUtc ?? _placementCompletedAtUtc;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('$_practiceLang seviyen $_myLevel olarak güncellendi.'),
        ),
      );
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
        _loadCatalogFilters(_practiceLang),
        _loadMyProfile(_practiceLang),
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
            const SizedBox(height: 14),
            _buildPersonalizedCard(cs),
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
          _buildCatalogFilters(cs),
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
                    level: _effectiveLevel,
                    unitNo: _effectiveUnit ??
                        (_availableUnits.isNotEmpty
                            ? _availableUnits.first.unitNo
                            : 1),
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

  Widget _buildCatalogFilters(ColorScheme cs) {
    final levels = _levelOptions;
    final effectiveLevel = _effectiveLevel;
    final units = _availableUnits;
    final effectiveUnit = _effectiveUnit;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              flex: 2,
              child: DropdownButtonFormField<String>(
                value: _practiceLang,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Dil', isDense: true),
                items: _langs
                    .map((l) => DropdownMenuItem(
                          value: l,
                          child: Text(l, overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: _onLanguageChanged,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 2,
              child: DropdownButtonFormField<String>(
                value: effectiveLevel,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Seviye', isDense: true),
                items: levels.map((code) {
                  final entry = _catalogLevels
                      .where((l) => l.level == code)
                      .firstOrNull;
                  final label = entry != null && entry.wordCount > 0
                      ? '$code (${entry.wordCount})'
                      : code;
                  return DropdownMenuItem(
                    value: code,
                    child: Text(label, overflow: TextOverflow.ellipsis),
                  );
                }).toList(),
                onChanged: _onLevelChanged,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 3,
              child: DropdownButtonFormField<int?>(
                value: effectiveUnit,
                isExpanded: true,
                decoration:
                    const InputDecoration(labelText: 'Ünite', isDense: true),
                items: [
                  const DropdownMenuItem<int?>(
                    value: null,
                    child: Text('Tüm Üniteler', overflow: TextOverflow.ellipsis),
                  ),
                  ...units.map((u) {
                    final label = u.wordCount > 0
                        ? 'Ünite ${u.unitNo} (${u.wordCount})'
                        : 'Ünite ${u.unitNo}';
                    return DropdownMenuItem<int?>(
                      value: u.unitNo,
                      child: Text(label, overflow: TextOverflow.ellipsis),
                    );
                  }),
                ],
                onChanged: (v) => setState(() => _selectedUnit = v),
              ),
            ),
          ],
        ),
        if (_loadingCatalog) ...[
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              minHeight: 2.5,
              color: cs.primary,
              backgroundColor: cs.surfaceContainerHighest,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildPersonalizedCard(ColorScheme cs) {
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF0F766E), Color(0xFF0284C7)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(18),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF0284C7).withOpacity(0.28),
            blurRadius: 14,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.2),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.auto_awesome_rounded,
                    color: Colors.amberAccent,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Sana Özel Oyun',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        _placementCompletedAtUtc != null
                            ? '$_practiceLang • Seviyene göre uyarlandı'
                            : '$_practiceLang • Seviyene ve zorluğa göre seçilir',
                        style: TextStyle(
                          color: Colors.white.withOpacity(0.86),
                          fontSize: 11.5,
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: Colors.black.withOpacity(0.24),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: Colors.white.withOpacity(0.35)),
                  ),
                  child: Text(
                    'Seviyem: $_myLevel',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  'Zorluk:',
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.92),
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                ..._difficultyOptions.map((opt) {
                  final value = opt.$1;
                  final label = opt.$2;
                  final selected = _difficulty == value;
                  return ChoiceChip(
                    label: Text(label),
                    selected: selected,
                    visualDensity: VisualDensity.compact,
                    showCheckmark: false,
                    labelStyle: TextStyle(
                      color:
                          selected ? const Color(0xFF0F172A) : Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                    selectedColor: Colors.amberAccent,
                    backgroundColor: Colors.white.withOpacity(0.16),
                    side: BorderSide(
                      color: selected
                          ? Colors.amberAccent
                          : Colors.white.withOpacity(0.35),
                    ),
                    onSelected:
                        _savingProfile ? null : (_) => _updateDifficulty(value),
                  );
                }),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                      side: BorderSide(color: Colors.white.withOpacity(0.6)),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 10),
                    ),
                    onPressed: _openLevelDialog,
                    icon: const Icon(Icons.tune_rounded, size: 17),
                    label: const Text(
                      'Seviyeni Belirle / Değiştir',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style:
                          TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: const Color(0xFF0F766E),
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 10),
                  ),
                  onPressed: _openPersonalizedGame,
                  icon: const Icon(Icons.play_arrow_rounded, size: 19),
                  label: const Text(
                    'Sana Özel Başlat',
                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
          ],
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
                '$_practiceLang • $_effectiveLevel • ${_unitSummaryLabel()}',
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      color: cs.onSurfaceVariant,
                      fontWeight: FontWeight.w600,
                    ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        _buildCatalogFilters(cs),
        const SizedBox(height: 12),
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

class _CatalogUnit {
  final int unitNo;
  final int wordCount;

  const _CatalogUnit({required this.unitNo, required this.wordCount});

  factory _CatalogUnit.fromJson(Map<String, dynamic> j) => _CatalogUnit(
        unitNo: _ArcadeBest._asInt(j['unitNo']),
        wordCount: _ArcadeBest._asInt(j['wordCount']),
      );
}

class _CatalogLevel {
  final String level;
  final int wordCount;
  final List<_CatalogUnit> units;

  const _CatalogLevel({
    required this.level,
    required this.wordCount,
    required this.units,
  });

  factory _CatalogLevel.fromJson(Map<String, dynamic> j) {
    final rawUnits = j['units'];
    final units = <_CatalogUnit>[];
    if (rawUnits is List) {
      for (final u in rawUnits) {
        if (u is Map) {
          units.add(_CatalogUnit.fromJson(Map<String, dynamic>.from(u)));
        }
      }
    }
    return _CatalogLevel(
      level: (j['level'] ?? '').toString().trim().toUpperCase(),
      wordCount: _ArcadeBest._asInt(j['wordCount']),
      units: units,
    );
  }
}

class _CatalogFilters {
  final String languageCode;
  final String? defaultLanguage;
  final String? defaultLevel;
  final List<_CatalogLevel> levels;

  const _CatalogFilters({
    required this.languageCode,
    this.defaultLanguage,
    this.defaultLevel,
    required this.levels,
  });

  factory _CatalogFilters.fromJson(Map<String, dynamic> j) {
    final rawLevels = j['levels'];
    final levels = <_CatalogLevel>[];
    if (rawLevels is List) {
      for (final l in rawLevels) {
        if (l is Map) {
          final parsed = _CatalogLevel.fromJson(Map<String, dynamic>.from(l));
          if (parsed.level.isNotEmpty) {
            levels.add(parsed);
          }
        }
      }
    }
    final defLang = j['defaultLanguage']?.toString().trim().toUpperCase();
    final defLvl = j['defaultLevel']?.toString().trim().toUpperCase();
    return _CatalogFilters(
      languageCode: (j['languageCode'] ?? '').toString().trim().toUpperCase(),
      defaultLanguage: (defLang != null && defLang.isNotEmpty) ? defLang : null,
      defaultLevel: (defLvl != null && defLvl.isNotEmpty) ? defLvl : null,
      levels: levels,
    );
  }
}

class _MyGameProfile {
  final String languageCode;
  final String currentLevel;
  final String preferredDifficulty;
  final String? placementCompletedAtUtc;

  const _MyGameProfile({
    required this.languageCode,
    required this.currentLevel,
    required this.preferredDifficulty,
    this.placementCompletedAtUtc,
  });

  factory _MyGameProfile.fromJson(Map<String, dynamic> j) => _MyGameProfile(
        languageCode: (j['languageCode'] ?? '').toString().trim().toUpperCase(),
        currentLevel: (j['currentLevel'] ?? '').toString().trim().toUpperCase(),
        preferredDifficulty: (j['preferredDifficulty'] ?? 'Normal').toString(),
        placementCompletedAtUtc: j['placementCompletedAtUtc']?.toString(),
      );
}

class _PlacementQuestion {
  final int orderNo;
  final String itemId;
  final String level;
  final String word;
  final bool isRtl;
  final String? grammarTag;
  final List<String> options;

  const _PlacementQuestion({
    required this.orderNo,
    required this.itemId,
    required this.level,
    required this.word,
    required this.isRtl,
    this.grammarTag,
    required this.options,
  });

  factory _PlacementQuestion.fromJson(Map<String, dynamic> j) {
    final rawOpts = j['options'];
    final opts = rawOpts is List
        ? rawOpts.map((e) => e.toString()).toList()
        : const <String>[];
    final tag = j['grammarTag']?.toString().trim();
    return _PlacementQuestion(
      orderNo: _ArcadeBest._asInt(j['orderNo']),
      itemId: (j['itemId'] ?? '').toString(),
      level: (j['level'] ?? '').toString().trim().toUpperCase(),
      word: (j['word'] ?? '').toString(),
      isRtl: j['isRtl'] == true,
      grammarTag: (tag != null && tag.isNotEmpty) ? tag : null,
      options: opts,
    );
  }
}

class _PlacementResult {
  final String languageCode;
  final int correctCount;
  final int totalQuestions;
  final double percent;
  final String assignedLevel;
  final _MyGameProfile? profile;

  const _PlacementResult({
    required this.languageCode,
    required this.correctCount,
    required this.totalQuestions,
    required this.percent,
    required this.assignedLevel,
    this.profile,
  });

  factory _PlacementResult.fromJson(Map<String, dynamic> j) {
    final rawPercent = j['percent'];
    final pct = rawPercent is num
        ? rawPercent.toDouble()
        : double.tryParse(rawPercent?.toString() ?? '') ?? 0.0;
    final rawProfile = j['profile'];
    return _PlacementResult(
      languageCode: (j['languageCode'] ?? '').toString().trim().toUpperCase(),
      correctCount: _ArcadeBest._asInt(j['correctCount']),
      totalQuestions: _ArcadeBest._asInt(j['totalQuestions']),
      percent: pct,
      assignedLevel:
          (j['assignedLevel'] ?? '').toString().trim().toUpperCase(),
      profile: rawProfile is Map
          ? _MyGameProfile.fromJson(Map<String, dynamic>.from(rawProfile))
          : null,
    );
  }
}

enum _PlacementStage { choose, quiz, result }

class _LevelAndPlacementDialog extends StatefulWidget {
  final Dio dio;
  final String languageCode;
  final String initialLevel;
  final String currentDifficulty;

  const _LevelAndPlacementDialog({
    required this.dio,
    required this.languageCode,
    required this.initialLevel,
    required this.currentDifficulty,
  });

  @override
  State<_LevelAndPlacementDialog> createState() =>
      _LevelAndPlacementDialogState();
}

class _LevelAndPlacementDialogState extends State<_LevelAndPlacementDialog> {
  static const _levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  _PlacementStage _stage = _PlacementStage.choose;
  late String _selectedLevel;
  bool _busy = false;
  String? _error;

  List<_PlacementQuestion> _questions = const [];
  final Map<String, String> _answers = {};
  int _index = 0;
  _PlacementResult? _result;

  @override
  void initState() {
    super.initState();
    _selectedLevel =
        _levels.contains(widget.initialLevel) ? widget.initialLevel : 'A1';
  }

  Future<void> _saveManualLevel() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.dio.put(
        '/games/my-profile',
        data: {
          'languageCode': widget.languageCode,
          'currentLevel': _selectedLevel,
          'preferredDifficulty': widget.currentDifficulty,
        },
      );
      if (!mounted) return;
      final profile = res.data is Map
          ? _MyGameProfile.fromJson(Map<String, dynamic>.from(res.data as Map))
          : _MyGameProfile(
              languageCode: widget.languageCode,
              currentLevel: _selectedLevel,
              preferredDifficulty: widget.currentDifficulty,
            );
      Navigator.of(context).pop(profile);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = extractError(e);
      });
    }
  }

  Future<void> _startPlacement() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.dio.post(
        '/games/placement/start',
        data: {'languageCode': widget.languageCode},
      );
      if (!mounted) return;
      final data = res.data is Map
          ? Map<String, dynamic>.from(res.data as Map)
          : <String, dynamic>{};
      final rawQuestions = data['questions'];
      final questions = <_PlacementQuestion>[];
      if (rawQuestions is List) {
        for (final q in rawQuestions) {
          if (q is Map) {
            questions
                .add(_PlacementQuestion.fromJson(Map<String, dynamic>.from(q)));
          }
        }
      }
      if (questions.isEmpty) {
        setState(() {
          _busy = false;
          _error = 'Bu dil için seviye testi sorusu bulunamadı.';
        });
        return;
      }
      setState(() {
        _questions = questions;
        _answers.clear();
        _index = 0;
        _stage = _PlacementStage.quiz;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = extractError(e);
      });
    }
  }

  Future<void> _submitPlacement() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final payload = _questions
          .map((q) => {
                'itemId': q.itemId,
                'selectedMeaning': _answers[q.itemId] ?? '',
              })
          .toList();
      final res = await widget.dio.post(
        '/games/placement/submit',
        data: {
          'languageCode': widget.languageCode,
          'answers': payload,
        },
      );
      if (!mounted) return;
      final result = res.data is Map
          ? _PlacementResult.fromJson(
              Map<String, dynamic>.from(res.data as Map))
          : _PlacementResult(
              languageCode: widget.languageCode,
              correctCount: 0,
              totalQuestions: _questions.length,
              percent: 0,
              assignedLevel: _selectedLevel,
            );
      setState(() {
        _result = result;
        _stage = _PlacementStage.result;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = extractError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return switch (_stage) {
      _PlacementStage.choose => _buildChooseDialog(cs),
      _PlacementStage.quiz => _buildQuizDialog(cs),
      _PlacementStage.result => _buildResultDialog(cs),
    };
  }

  Widget _buildErrorBanner(ColorScheme cs) {
    if (_error == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: cs.errorContainer,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Text(
          _error!,
          style: TextStyle(color: cs.onErrorContainer, fontSize: 13),
        ),
      ),
    );
  }

  Widget _buildChooseDialog(ColorScheme cs) {
    return AlertDialog(
      title: Text('${widget.languageCode} Seviyeni Belirle'),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 400),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _buildErrorBanner(cs),
              Text(
                'Seviyeni kendin seçebilir ya da 10 soruluk hızlı seviye testini çözebilirsin.',
                style: Theme.of(context)
                    .textTheme
                    .bodySmall
                    ?.copyWith(color: cs.onSurfaceVariant),
              ),
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                value: _selectedLevel,
                decoration: const InputDecoration(
                  labelText: 'Seviye',
                  isDense: true,
                ),
                items: _levels
                    .map((l) => DropdownMenuItem(value: l, child: Text(l)))
                    .toList(),
                onChanged: _busy
                    ? null
                    : (v) {
                        if (v != null) setState(() => _selectedLevel = v);
                      },
              ),
              const SizedBox(height: 10),
              FilledButton(
                onPressed: _busy ? null : _saveManualLevel,
                child: _busy
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Seviyeyi Kaydet'),
              ),
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Row(
                  children: [
                    Expanded(child: Divider()),
                    Padding(
                      padding: EdgeInsets.symmetric(horizontal: 10),
                      child: Text('veya', style: TextStyle(fontSize: 12)),
                    ),
                    Expanded(child: Divider()),
                  ],
                ),
              ),
              FilledButton.tonalIcon(
                onPressed: _busy ? null : _startPlacement,
                icon: const Icon(Icons.quiz_rounded, size: 18),
                label: const Text('10 Soruluk Seviye Testi'),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('Kapat'),
        ),
      ],
    );
  }

  Widget _buildQuizDialog(ColorScheme cs) {
    final q = _questions[_index];
    final selected = _answers[q.itemId];
    final isLast = _index == _questions.length - 1;
    final progress = (_index + 1) / _questions.length;

    return AlertDialog(
      title: Row(
        children: [
          Expanded(
            child: Text(
              'Soru ${_index + 1} / ${_questions.length}',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          ),
          if (q.level.isNotEmpty)
            Chip(
              label: Text(q.level),
              visualDensity: VisualDensity.compact,
            ),
        ],
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(value: progress, minHeight: 6),
              ),
              const SizedBox(height: 14),
              _buildErrorBanner(cs),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
                decoration: BoxDecoration(
                  color: cs.primaryContainer.withOpacity(0.45),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  children: [
                    DirectionalLanguageText(
                      q.word,
                      isRtl: q.isRtl,
                      lang: widget.languageCode,
                      textAlign: TextAlign.center,
                      style:
                          Theme.of(context).textTheme.headlineSmall?.copyWith(
                                fontWeight: FontWeight.w800,
                              ),
                    ),
                    if (q.grammarTag != null) ...[
                      const SizedBox(height: 6),
                      Text(
                        q.grammarTag!,
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                              color: cs.onSurfaceVariant,
                            ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Doğru anlamı seç:',
                style: Theme.of(context)
                    .textTheme
                    .labelMedium
                    ?.copyWith(color: cs.onSurfaceVariant),
              ),
              const SizedBox(height: 8),
              ...q.options.map((opt) {
                final isSelected = selected == opt;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: isSelected
                      ? FilledButton.tonal(
                          style: FilledButton.styleFrom(
                            alignment: Alignment.centerLeft,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 12),
                            side: BorderSide(color: cs.primary, width: 1.5),
                          ),
                          onPressed: _busy
                              ? null
                              : () => setState(() => _answers[q.itemId] = opt),
                          child: Text(opt),
                        )
                      : OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            alignment: Alignment.centerLeft,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 14, vertical: 12),
                          ),
                          onPressed: _busy
                              ? null
                              : () => setState(() => _answers[q.itemId] = opt),
                          child: Text(opt),
                        ),
                );
              }),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy
              ? null
              : () {
                  if (_index > 0) {
                    setState(() => _index--);
                  } else {
                    Navigator.of(context).pop();
                  }
                },
          child: Text(_index > 0 ? 'Önceki' : 'Vazgeç'),
        ),
        FilledButton(
          onPressed: (_busy || selected == null)
              ? null
              : () {
                  if (isLast) {
                    _submitPlacement();
                  } else {
                    setState(() => _index++);
                  }
                },
          child: _busy
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Text(isLast ? 'Testi Bitir' : 'Sonraki'),
        ),
      ],
    );
  }

  Widget _buildResultDialog(ColorScheme cs) {
    final r = _result!;
    final profile = r.profile ??
        _MyGameProfile(
          languageCode: widget.languageCode,
          currentLevel:
              r.assignedLevel.isNotEmpty ? r.assignedLevel : _selectedLevel,
          preferredDifficulty: widget.currentDifficulty,
        );

    return AlertDialog(
      title: const Text('Seviye Testi Tamamlandı'),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 380),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: const Color(0xFF059669).withOpacity(0.14),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.emoji_events_rounded,
                color: Color(0xFF059669),
                size: 44,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Belirlenen Seviyen: ${profile.currentLevel}',
              style: Theme.of(context)
                  .textTheme
                  .titleLarge
                  ?.copyWith(fontWeight: FontWeight.w800),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              '${r.correctCount} / ${r.totalQuestions} doğru (%${r.percent.toStringAsFixed(0)})',
              style: Theme.of(context)
                  .textTheme
                  .bodyMedium
                  ?.copyWith(color: cs.onSurfaceVariant),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
      actions: [
        FilledButton(
          onPressed: () => Navigator.of(context).pop(profile),
          child: const Text('Tamam'),
        ),
      ],
    );
  }
}
