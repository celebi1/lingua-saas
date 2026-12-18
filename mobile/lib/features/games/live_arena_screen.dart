import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:signalr_netcore/signalr_client.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

enum _ArenaPhase { pinEntry, lobby, question, revealed, finished }

class _AnswerFeedback {
  final bool accepted;
  final bool isCorrect;
  final int points;
  final int totalScore;
  final int streak;

  const _AnswerFeedback({
    required this.accepted,
    required this.isCorrect,
    required this.points,
    required this.totalScore,
    required this.streak,
  });
}

class LiveArenaScreen extends ConsumerStatefulWidget {
  const LiveArenaScreen({super.key});

  @override
  ConsumerState<LiveArenaScreen> createState() => _LiveArenaScreenState();
}

class _LiveArenaScreenState extends ConsumerState<LiveArenaScreen> {
  static const _optionColors = <Color>[
    Color(0xFFE11D48),
    Color(0xFF2563EB),
    Color(0xFFD97706),
    Color(0xFF059669),
  ];

  static const _optionIcons = <IconData>[
    Icons.change_history_rounded,
    Icons.square_rounded,
    Icons.circle_rounded,
    Icons.star_rounded,
  ];

  final _pinCtrl = TextEditingController();
  HubConnection? _hub;
  Timer? _timer;

  _ArenaPhase _phase = _ArenaPhase.pinEntry;
  bool _connecting = false;
  String? _error;
  String? _joinedPin;

  // Session info
  String? _sessionId;
  String _title = '';
  String _className = '';
  String _language = 'EN';
  int _questionCount = 0;

  // Participants / leaderboard
  List<ArenaParticipantModel> _participants = const [];
  List<ArenaParticipantModel> _leaderboard = const [];
  List<ArenaParticipantModel> _podium = const [];

  // Current question state
  int _questionIndex = 0;
  int _questionTotal = 0;
  String _prompt = '';
  List<String> _options = const [];
  bool _isRtl = false;
  String? _grammarTag;
  int _totalSeconds = 20;
  double _remainingSeconds = 20;

  // Answer state
  int? _selectedIndex;
  bool _submitting = false;
  _AnswerFeedback? _feedback;
  int _myTotalScore = 0;

  // Revealed state
  int? _correctIndex;
  List<int> _optionCounts = const [];

  @override
  void dispose() {
    _stopTimer();
    _disconnectHub();
    _pinCtrl.dispose();
    super.dispose();
  }

  void _stopTimer() {
    _timer?.cancel();
    _timer = null;
  }

  void _startTimer(int seconds, DateTime? serverTimeUtc) {
    _stopTimer();
    final safeSeconds = seconds > 0 ? seconds : 20;
    double initialRemaining = safeSeconds.toDouble();
    if (serverTimeUtc != null) {
      final elapsed =
          DateTime.now().toUtc().difference(serverTimeUtc.toUtc()).inMilliseconds /
              1000.0;
      if (elapsed > 0 && elapsed < safeSeconds) {
        initialRemaining = safeSeconds - elapsed;
      } else if (elapsed >= safeSeconds) {
        initialRemaining = 0;
      }
    }
    _totalSeconds = safeSeconds;
    _remainingSeconds = initialRemaining;
    if (initialRemaining <= 0) return;

    final endsAt = DateTime.now().add(
      Duration(milliseconds: (initialRemaining * 1000).round()),
    );
    _timer = Timer.periodic(const Duration(milliseconds: 100), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      final leftMs = endsAt.difference(DateTime.now()).inMilliseconds;
      if (leftMs <= 0) {
        t.cancel();
        setState(() => _remainingSeconds = 0);
      } else {
        setState(() => _remainingSeconds = leftMs / 1000.0);
      }
    });
  }

  Future<void> _disconnectHub() async {
    final hub = _hub;
    _hub = null;
    if (hub == null) return;
    try {
      await hub.stop();
    } catch (_) {}
  }

  String _cleanHubError(Object e) {
    final raw = extractError(e);
    const marker = 'HubException:';
    final idx = raw.indexOf(marker);
    if (idx != -1) {
      return raw.substring(idx + marker.length).trim();
    }
    return raw;
  }

  List<ArenaParticipantModel> _parseParticipants(dynamic raw) {
    if (raw is! List) return const [];
    final out = <ArenaParticipantModel>[];
    for (final item in raw) {
      if (item is Map) {
        out.add(ArenaParticipantModel.fromJson(Map<String, dynamic>.from(item)));
      }
    }
    out.sort((a, b) {
      if (a.rank > 0 && b.rank > 0) return a.rank.compareTo(b.rank);
      return b.totalScore.compareTo(a.totalScore);
    });
    return out;
  }

  int _readInt(dynamic v, [int fallback = 0]) {
    if (v is int) return v;
    if (v is num) return v.toInt();
    return int.tryParse(v?.toString() ?? '') ?? fallback;
  }

  Future<void> _joinByPin() async {
    final pin = _pinCtrl.text.trim();
    if (pin.length != 6) {
      setState(() => _error = 'Lütfen 6 haneli PIN kodunu girin.');
      return;
    }
    if (_connecting) return;

    FocusScope.of(context).unfocus();
    setState(() {
      _connecting = true;
      _error = null;
    });

    await _disconnectHub();
    HubConnection? hub;
    try {
      final storage = ref.read(tokenStorageProvider);
      final token = await storage.readAccess();
      hub = HubConnectionBuilder()
          .withUrl(
            '$apiBaseUrl/hubs/live-arena',
            options: HttpConnectionOptions(
              accessTokenFactory: () async => token ?? '',
            ),
          )
          .withAutomaticReconnect()
          .build();

      hub.on('LobbyUpdated', _onLobbyUpdated);
      hub.on('QuestionStarted', _onQuestionStarted);
      hub.on('QuestionEnded', _onQuestionEnded);
      hub.on('GameFinished', _onGameFinished);

      hub.onreconnected(({connectionId}) async {
        final activePin = _joinedPin;
        if (activePin == null || _phase == _ArenaPhase.finished) return;
        try {
          await _hub?.invoke('JoinByPin', args: <Object>[activePin]);
        } catch (_) {}
      });

      await hub.start();
      final result = await hub.invoke('JoinByPin', args: <Object>[pin]);
      if (!mounted) {
        await hub.stop();
        return;
      }

      if (result is! Map) {
        throw Exception('Geçersiz oturum yanıtı alındı.');
      }
      final data = Map<String, dynamic>.from(result);
      _hub = hub;
      _joinedPin = pin;
      setState(() {
        _sessionId = data['sessionId']?.toString();
        _title = data['title']?.toString() ?? 'Canlı Yarışma';
        _className = data['className']?.toString() ?? '';
        _language = data['language']?.toString() ?? 'EN';
        _questionCount = _readInt(data['questionCount']);
        _connecting = false;
        _error = null;
        if (_phase == _ArenaPhase.pinEntry) {
          _phase = _ArenaPhase.lobby;
        }
      });
    } catch (e) {
      try {
        await hub?.stop();
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _connecting = false;
        _error = _cleanHubError(e);
      });
    }
  }

  void _onLobbyUpdated(List<Object?>? args) {
    if (!mounted || args == null || args.isEmpty) return;
    final list = _parseParticipants(args.first);
    setState(() {
      _participants = list;
    });
  }

  void _onQuestionStarted(List<Object?>? args) {
    if (!mounted || args == null || args.isEmpty) return;
    final raw = args.first;
    if (raw is! Map) return;
    final m = Map<String, dynamic>.from(raw);
    final index = _readInt(m['index']);
    final total = _readInt(m['total'], _questionCount);
    final prompt = m['prompt']?.toString() ?? '';
    final options = (m['options'] is List)
        ? (m['options'] as List).map((e) => e?.toString() ?? '').toList()
        : <String>[];
    final isRtl = m['isRtl'] as bool? ?? false;
    final grammarTag = m['grammarTag']?.toString();
    final seconds = _readInt(m['seconds'], 20);
    final serverTimeUtc = m['serverTimeUtc'] != null
        ? DateTime.tryParse(m['serverTimeUtc'].toString())
        : null;

    setState(() {
      _phase = _ArenaPhase.question;
      _questionIndex = index;
      _questionTotal = total > 0 ? total : _questionCount;
      _prompt = prompt;
      _options = options;
      _isRtl = isRtl;
      _grammarTag =
          (grammarTag != null && grammarTag.trim().isNotEmpty) ? grammarTag : null;
      _selectedIndex = null;
      _submitting = false;
      _feedback = null;
      _correctIndex = null;
      _optionCounts = const [];
    });
    _startTimer(seconds, serverTimeUtc);
  }

  void _onQuestionEnded(List<Object?>? args) {
    if (!mounted || args == null || args.isEmpty) return;
    final raw = args.first;
    if (raw is! Map) return;
    final m = Map<String, dynamic>.from(raw);
    _stopTimer();
    final correctIndex =
        m['correctIndex'] != null ? _readInt(m['correctIndex']) : null;
    final counts = (m['optionCounts'] is List)
        ? (m['optionCounts'] as List).map((e) => _readInt(e)).toList()
        : <int>[];
    final board = _parseParticipants(m['leaderboard']);

    setState(() {
      _phase = _ArenaPhase.revealed;
      _correctIndex = correctIndex;
      _optionCounts = counts;
      _leaderboard = board;
      _submitting = false;
    });
  }

  void _onGameFinished(List<Object?>? args) {
    if (!mounted || args == null || args.isEmpty) return;
    final raw = args.first;
    if (raw is! Map) return;
    final m = Map<String, dynamic>.from(raw);
    _stopTimer();
    final board = _parseParticipants(m['leaderboard']);
    var podium = _parseParticipants(m['podium']);
    if (podium.isEmpty && board.isNotEmpty) {
      podium = board.take(3).toList();
    }

    setState(() {
      _phase = _ArenaPhase.finished;
      _leaderboard = board;
      _podium = podium;
      _submitting = false;
    });
  }

  Future<void> _submitAnswer(int selectedIndex) async {
    final hub = _hub;
    final sessionId = _sessionId;
    if (hub == null ||
        sessionId == null ||
        _selectedIndex != null ||
        _submitting ||
        _phase != _ArenaPhase.question) {
      return;
    }

    setState(() {
      _selectedIndex = selectedIndex;
      _submitting = true;
    });

    try {
      final result = await hub.invoke(
        'SubmitAnswer',
        args: <Object>[sessionId, _questionIndex, selectedIndex],
      );
      if (!mounted) return;
      if (result is Map) {
        final m = Map<String, dynamic>.from(result);
        final fb = _AnswerFeedback(
          accepted: m['accepted'] as bool? ?? true,
          isCorrect: m['isCorrect'] as bool? ?? false,
          points: _readInt(m['points']),
          totalScore: _readInt(m['totalScore'], _myTotalScore),
          streak: _readInt(m['streak']),
        );
        setState(() {
          _submitting = false;
          _feedback = fb;
          if (fb.accepted) {
            _myTotalScore = fb.totalScore;
          }
        });
      } else {
        setState(() => _submitting = false);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _selectedIndex = null;
        _submitting = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_cleanHubError(e))),
      );
    }
  }

  ArenaParticipantModel? _findMe(List<ArenaParticipantModel> list) {
    final myId = ref.read(authProvider).user?.id;
    if (myId == null) return null;
    for (final p in list) {
      if (p.studentId == myId) return p;
    }
    return null;
  }

  Future<void> _exitArena() async {
    _stopTimer();
    await _disconnectHub();
    if (!mounted) return;
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/student/games');
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final myId = ref.watch(authProvider).user?.id;

    return Scaffold(
      appBar: AppBar(
        title: Text(_phase == _ArenaPhase.pinEntry ? 'Canlı Yarışma' : _title),
        leading: IconButton(
          icon: const Icon(Icons.close_rounded),
          tooltip: 'Çıkış',
          onPressed: _exitArena,
        ),
        actions: [
          if (_phase != _ArenaPhase.pinEntry && _myTotalScore > 0)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: Center(
                child: Chip(
                  avatar: const Icon(
                    Icons.bolt_rounded,
                    size: 16,
                    color: Color(0xFFD97706),
                  ),
                  label: Text(
                    '$_myTotalScore',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  visualDensity: VisualDensity.compact,
                ),
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: switch (_phase) {
          _ArenaPhase.pinEntry => _buildPinEntry(cs),
          _ArenaPhase.lobby => _buildLobby(cs, myId),
          _ArenaPhase.question => _buildQuestion(cs),
          _ArenaPhase.revealed => _buildRevealed(cs, myId),
          _ArenaPhase.finished => _buildFinished(cs, myId),
        },
      ),
    );
  }

  Widget _buildPinEntry(ColorScheme cs) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Container(
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF4F46E5), Color(0xFF7C3AED)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF4F46E5).withOpacity(0.32),
                  blurRadius: 24,
                  offset: const Offset(0, 12),
                ),
              ],
            ),
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.18),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.bolt_rounded,
                    size: 40,
                    color: Colors.amberAccent,
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Canlı Arenaya Katıl',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Öğretmeninin paylaştığı 6 haneli oyun PIN kodunu gir.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14,
                    color: Colors.white.withOpacity(0.88),
                  ),
                ),
                const SizedBox(height: 24),
                TextField(
                  controller: _pinCtrl,
                  maxLength: 6,
                  enabled: !_connecting,
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.center,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  style: const TextStyle(
                    fontSize: 30,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 10,
                    color: Color(0xFF1E1B4B),
                  ),
                  decoration: InputDecoration(
                    counterText: '',
                    hintText: '000000',
                    hintStyle: TextStyle(
                      color: const Color(0xFF1E1B4B).withOpacity(0.25),
                      letterSpacing: 10,
                    ),
                    filled: true,
                    fillColor: Colors.white,
                    contentPadding: const EdgeInsets.symmetric(
                      vertical: 16,
                      horizontal: 12,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: BorderSide.none,
                    ),
                  ),
                  onSubmitted: (_) => _joinByPin(),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 14),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.redAccent.withOpacity(0.22),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: Colors.white.withOpacity(0.4),
                      ),
                    ),
                    child: Text(
                      _error!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  height: 52,
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: Colors.amber,
                      foregroundColor: const Color(0xFF1E1B4B),
                      textStyle: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    onPressed: _connecting ? null : _joinByPin,
                    child: _connecting
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.5,
                              color: Color(0xFF1E1B4B),
                            ),
                          )
                        : const Text('Yarışmaya Katıl'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildLobby(ColorScheme cs, String? myId) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Card(
          color: cs.primaryContainer.withOpacity(0.55),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                Text(
                  _title,
                  textAlign: TextAlign.center,
                  style: Theme.of(context)
                      .textTheme
                      .headlineSmall
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
                if (_className.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    _className,
                    style: Theme.of(context)
                        .textTheme
                        .titleSmall
                        ?.copyWith(color: cs.onSurfaceVariant),
                  ),
                ],
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: [
                    Chip(
                      avatar: const Icon(Icons.groups_rounded, size: 18),
                      label: Text('${_participants.length} Oyuncu'),
                    ),
                    if (_questionCount > 0)
                      Chip(
                        avatar: const Icon(Icons.quiz_outlined, size: 18),
                        label: Text('$_questionCount Soru'),
                      ),
                    Chip(
                      avatar: const Icon(Icons.translate_rounded, size: 18),
                      label: Text(_language.toUpperCase()),
                    ),
                  ],
                ),
                const SizedBox(height: 20),
                const CircularProgressIndicator(),
                const SizedBox(height: 12),
                Text(
                  'Öğretmenin yarışmayı başlatması bekleniyor...',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: cs.onSurfaceVariant,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        Text(
          'Katılımcılar (${_participants.length})',
          style: Theme.of(context)
              .textTheme
              .titleMedium
              ?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 10),
        if (_participants.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(
                'Oyuncu listesi yükleniyor...',
                style: TextStyle(color: cs.onSurfaceVariant),
              ),
            ),
          )
        else
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _participants.map((p) {
              final isMe = myId != null && p.studentId == myId;
              final initial = p.displayName.trim().isNotEmpty
                  ? p.displayName.trim()[0].toUpperCase()
                  : '?';
              return Chip(
                backgroundColor: isMe ? cs.primaryContainer : null,
                avatar: CircleAvatar(
                  backgroundColor: isMe ? cs.primary : cs.secondaryContainer,
                  foregroundColor:
                      isMe ? cs.onPrimary : cs.onSecondaryContainer,
                  child: Text(
                    initial,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                label: Text(
                  isMe ? '${p.displayName} (Sen)' : p.displayName,
                  style: TextStyle(
                    fontWeight: isMe ? FontWeight.bold : FontWeight.w500,
                  ),
                ),
              );
            }).toList(),
          ),
      ],
    );
  }

  Widget _buildQuestion(ColorScheme cs) {
    final secs = _remainingSeconds.ceil().clamp(0, _totalSeconds);
    final progress = _totalSeconds > 0
        ? (_remainingSeconds / _totalSeconds).clamp(0.0, 1.0)
        : 0.0;
    final urgent = secs <= 5 && _selectedIndex == null;
    final locked = _selectedIndex != null || _submitting || _remainingSeconds <= 0;

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Text(
                'Soru ${_questionIndex + 1}${_questionTotal > 0 ? ' / $_questionTotal' : ''}',
                style: Theme.of(context)
                    .textTheme
                    .titleMedium
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              if (_grammarTag != null) ...[
                const SizedBox(width: 8),
                Flexible(
                  child: Chip(
                    label: Text(
                      _grammarTag!,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11),
                    ),
                    visualDensity: VisualDensity.compact,
                    padding: EdgeInsets.zero,
                  ),
                ),
              ],
              const Spacer(),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: urgent
                      ? const Color(0xFFE11D48).withOpacity(0.15)
                      : cs.primaryContainer,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.timer_rounded,
                      size: 16,
                      color: urgent
                          ? const Color(0xFFE11D48)
                          : cs.onPrimaryContainer,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      '${secs}s',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: urgent
                            ? const Color(0xFFE11D48)
                            : cs.onPrimaryContainer,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 10,
              color: urgent ? const Color(0xFFE11D48) : cs.primary,
              backgroundColor: cs.surfaceContainerHighest,
            ),
          ),
          const SizedBox(height: 16),
          Card(
            elevation: 1,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
              child: Center(
                child: DirectionalLanguageText(
                  _prompt,
                  isRtl: _isRtl,
                  lang: _language,
                  textAlign: TextAlign.center,
                  style: Theme.of(context)
                      .textTheme
                      .titleLarge
                      ?.copyWith(fontWeight: FontWeight.w700, height: 1.3),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 280),
            transitionBuilder: (child, anim) => ScaleTransition(
              scale: CurvedAnimation(parent: anim, curve: Curves.elasticOut),
              child: FadeTransition(opacity: anim, child: child),
            ),
            child: _feedback != null
                ? _buildFeedbackBanner(_feedback!)
                : _submitting
                    ? const Padding(
                        key: ValueKey('submitting'),
                        padding: EdgeInsets.symmetric(vertical: 8),
                        child: Center(
                          child: SizedBox(
                            width: 24,
                            height: 24,
                            child: CircularProgressIndicator(strokeWidth: 2.5),
                          ),
                        ),
                      )
                    : const SizedBox.shrink(key: ValueKey('idle')),
          ),
          if (_feedback != null || _submitting) const SizedBox(height: 12),
          Expanded(
            child: _buildOptionsGrid(locked),
          ),
        ],
      ),
    );
  }

  Widget _buildFeedbackBanner(_AnswerFeedback fb) {
    final bool ok = fb.accepted && fb.isCorrect;
    final Color bg = !fb.accepted
        ? const Color(0xFF64748B)
        : ok
            ? const Color(0xFF059669)
            : const Color(0xFFE11D48);
    final String label = !fb.accepted
        ? 'Cevap alınmadı'
        : ok
            ? (fb.points > 0 ? '+${fb.points} Puan!' : 'Doğru!')
            : 'Yanlış';

    return AnimatedScale(
      key: ValueKey('fb_${fb.accepted}_${fb.isCorrect}_${fb.points}'),
      scale: 1.0,
      duration: const Duration(milliseconds: 220),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: bg.withOpacity(0.35),
              blurRadius: 14,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              ok
                  ? Icons.check_circle_rounded
                  : !fb.accepted
                      ? Icons.info_outline_rounded
                      : Icons.cancel_rounded,
              color: Colors.white,
              size: 24,
            ),
            const SizedBox(width: 8),
            Text(
              label,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 20,
                fontWeight: FontWeight.w800,
              ),
            ),
            if (ok && fb.streak >= 2) ...[
              const SizedBox(width: 12),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.22),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.local_fire_department_rounded,
                      color: Colors.amberAccent,
                      size: 18,
                    ),
                    const SizedBox(width: 2),
                    Text(
                      '${fb.streak}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildOptionsGrid(bool locked) {
    if (_options.length <= 2) {
      return Column(
        children: List.generate(_options.length, (i) {
          return Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: i == _options.length - 1 ? 0 : 10),
              child: _buildOptionTile(i, locked),
            ),
          );
        }),
      );
    }

    final rows = <Widget>[];
    for (int r = 0; r < _options.length; r += 2) {
      final hasSecond = r + 1 < _options.length;
      rows.add(
        Expanded(
          child: Padding(
            padding: EdgeInsets.only(bottom: r + 2 >= _options.length ? 0 : 10),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: _buildOptionTile(r, locked)),
                if (hasSecond) ...[
                  const SizedBox(width: 10),
                  Expanded(child: _buildOptionTile(r + 1, locked)),
                ],
              ],
            ),
          ),
        ),
      );
    }
    return Column(children: rows);
  }

  Widget _buildOptionTile(int index, bool locked) {
    final baseColor = _optionColors[index % _optionColors.length];
    final icon = _optionIcons[index % _optionIcons.length];
    final isSelected = _selectedIndex == index;
    final dimmed = _selectedIndex != null && !isSelected;

    return AnimatedOpacity(
      duration: const Duration(milliseconds: 200),
      opacity: dimmed ? 0.38 : 1.0,
      child: Material(
        color: baseColor,
        borderRadius: BorderRadius.circular(18),
        elevation: isSelected ? 6 : 2,
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: locked ? null : () => _submitAnswer(index),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              border: isSelected
                  ? Border.all(color: Colors.white, width: 3.5)
                  : null,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Icon(icon, color: Colors.white.withOpacity(0.9), size: 22),
                    if (isSelected)
                      const Icon(
                        Icons.check_circle_rounded,
                        color: Colors.white,
                        size: 22,
                      ),
                  ],
                ),
                const Spacer(),
                DirectionalLanguageText(
                  _options[index],
                  isRtl: _isRtl,
                  lang: _language,
                  textAlign: TextAlign.center,
                  maxLines: 4,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                    height: 1.2,
                  ),
                ),
                const Spacer(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildRevealed(ColorScheme cs, String? myId) {
    final me = _findMe(_leaderboard);
    final myRank = me?.rank;
    final myScore = me?.totalScore ?? _myTotalScore;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          color: cs.primaryContainer.withOpacity(0.5),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                Column(
                  children: [
                    Text(
                      'Sıralaman',
                      style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      myRank != null && myRank > 0 ? '#$myRank' : '-',
                      style: Theme.of(context)
                          .textTheme
                          .headlineSmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                Container(
                  width: 1,
                  height: 36,
                  color: cs.outlineVariant,
                ),
                Column(
                  children: [
                    Text(
                      'Toplam Puan',
                      style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '$myScore',
                      style: Theme.of(context)
                          .textTheme
                          .headlineSmall
                          ?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: cs.primary,
                          ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (_prompt.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: DirectionalLanguageText(
              _prompt,
              isRtl: _isRtl,
              lang: _language,
              textAlign: TextAlign.center,
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.bold),
            ),
          ),
          const SizedBox(height: 8),
        ],
        ...List.generate(_options.length, (i) {
          final isCorrect = _correctIndex == i;
          final isSelected = _selectedIndex == i;
          final count = i < _optionCounts.length ? _optionCounts[i] : null;
          final baseColor = _optionColors[i % _optionColors.length];

          Color bg = baseColor.withOpacity(isCorrect ? 1.0 : 0.25);
          Color fg = isCorrect ? Colors.white : cs.onSurface;
          BorderSide border = BorderSide.none;
          if (isCorrect) {
            bg = const Color(0xFF059669);
            fg = Colors.white;
            border = const BorderSide(color: Color(0xFF064E3B), width: 2);
          } else if (isSelected) {
            border = const BorderSide(color: Color(0xFFE11D48), width: 2);
          }

          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(14),
                border: Border.fromBorderSide(border),
              ),
              child: Row(
                children: [
                  Icon(
                    isCorrect
                        ? Icons.check_circle_rounded
                        : isSelected
                            ? Icons.cancel_rounded
                            : _optionIcons[i % _optionIcons.length],
                    color: isCorrect
                        ? Colors.white
                        : isSelected
                            ? const Color(0xFFE11D48)
                            : baseColor,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: DirectionalLanguageText(
                      _options[i],
                      isRtl: _isRtl,
                      lang: _language,
                      style: TextStyle(
                        color: fg,
                        fontWeight:
                            isCorrect ? FontWeight.bold : FontWeight.w500,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  if (count != null) ...[
                    const SizedBox(width: 8),
                    Text(
                      '$count',
                      style: TextStyle(
                        color: fg.withOpacity(0.9),
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          );
        }),
        if (_leaderboard.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text(
            'Anlık Sıralama',
            style: Theme.of(context)
                .textTheme
                .titleSmall
                ?.copyWith(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          ..._leaderboard.take(5).map((p) {
            final isMe = myId != null && p.studentId == myId;
            return Card(
              color: isMe ? cs.primaryContainer.withOpacity(0.45) : null,
              child: ListTile(
                dense: true,
                leading: Text(
                  '#${p.rank}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                title: Text(
                  isMe ? '${p.displayName} (Sen)' : p.displayName,
                  style: TextStyle(
                    fontWeight: isMe ? FontWeight.bold : FontWeight.w500,
                  ),
                ),
                trailing: Text(
                  '${p.totalScore} P',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
            );
          }),
        ],
        const SizedBox(height: 20),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            const SizedBox(width: 10),
            Text(
              'Sonraki soru bekleniyor...',
              style: TextStyle(
                color: cs.onSurfaceVariant,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _buildFinished(ColorScheme cs, String? myId) {
    final first = _podium.isNotEmpty ? _podium[0] : null;
    final second = _podium.length > 1 ? _podium[1] : null;
    final third = _podium.length > 2 ? _podium[2] : null;
    final me = _findMe(_leaderboard) ?? _findMe(_podium);
    final myRank = me?.rank;
    final myScore = me?.totalScore ?? _myTotalScore;

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const Icon(
                Icons.emoji_events_rounded,
                size: 48,
                color: Color(0xFFF59E0B),
              ),
              const SizedBox(height: 6),
              Text(
                'Yarışma Tamamlandı!',
                textAlign: TextAlign.center,
                style: Theme.of(context)
                    .textTheme
                    .headlineSmall
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 24),
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: _buildPodiumColumn(
                      participant: second,
                      place: 2,
                      height: 110,
                      color: const Color(0xFF94A3B8),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildPodiumColumn(
                      participant: first,
                      place: 1,
                      height: 150,
                      color: const Color(0xFFF59E0B),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _buildPodiumColumn(
                      participant: third,
                      place: 3,
                      height: 86,
                      color: const Color(0xFFB45309),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Card(
                color: cs.primaryContainer.withOpacity(0.55),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      Column(
                        children: [
                          Text(
                            'Sıralaman',
                            style: TextStyle(
                              color: cs.onSurfaceVariant,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            myRank != null && myRank > 0 ? '#$myRank' : '-',
                            style: Theme.of(context)
                                .textTheme
                                .headlineSmall
                                ?.copyWith(fontWeight: FontWeight.bold),
                          ),
                        ],
                      ),
                      Container(
                        width: 1,
                        height: 36,
                        color: cs.outlineVariant,
                      ),
                      Column(
                        children: [
                          Text(
                            'Toplam Puanın',
                            style: TextStyle(
                              color: cs.onSurfaceVariant,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '$myScore',
                            style: Theme.of(context)
                                .textTheme
                                .headlineSmall
                                ?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: cs.primary,
                                ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              if (_leaderboard.isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(
                  'Tüm Sıralama',
                  style: Theme.of(context)
                      .textTheme
                      .titleMedium
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                ..._leaderboard.map((p) {
                  final isMe = myId != null && p.studentId == myId;
                  return Card(
                    color: isMe ? cs.primaryContainer.withOpacity(0.45) : null,
                    child: ListTile(
                      leading: SizedBox(
                        width: 32,
                        child: Center(
                          child: Text(
                            '#${p.rank}',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                        ),
                      ),
                      title: Text(
                        isMe ? '${p.displayName} (Sen)' : p.displayName,
                        style: TextStyle(
                          fontWeight: isMe ? FontWeight.bold : FontWeight.w500,
                        ),
                      ),
                      subtitle: Text('${p.correctCount} doğru'),
                      trailing: Chip(
                        label: Text('${p.totalScore} P'),
                        visualDensity: VisualDensity.compact,
                      ),
                    ),
                  );
                }),
              ],
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
          child: SizedBox(
            width: double.infinity,
            height: 50,
            child: FilledButton.icon(
              onPressed: _exitArena,
              icon: const Icon(Icons.exit_to_app_rounded),
              label: const Text('Çıkış'),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPodiumColumn({
    required ArenaParticipantModel? participant,
    required int place,
    required double height,
    required Color color,
  }) {
    final medal = switch (place) {
      1 => '🥇',
      2 => '🥈',
      _ => '🥉',
    };
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(medal, style: const TextStyle(fontSize: 28)),
        const SizedBox(height: 4),
        Text(
          participant?.displayName ?? '-',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
        ),
        if (participant != null)
          Text(
            '${participant.totalScore} P',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        const SizedBox(height: 6),
        Container(
          height: height,
          width: double.infinity,
          decoration: BoxDecoration(
            color: participant != null ? color : color.withOpacity(0.22),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
          ),
          alignment: Alignment.topCenter,
          padding: const EdgeInsets.only(top: 12),
          child: Text(
            '$place',
            style: const TextStyle(
              color: Colors.white,
              fontSize: 28,
              fontWeight: FontWeight.w900,
            ),
          ),
        ),
      ],
    );
  }
}
