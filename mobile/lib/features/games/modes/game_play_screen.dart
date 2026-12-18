import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api_client.dart';
import '../../../core/models.dart';
import '../../../core/widgets.dart';
import '../engine/game_api.dart';
import 'mode_widgets.dart';

class GamePlayScreen extends ConsumerStatefulWidget {
  final GameSessionModel session;

  const GamePlayScreen({super.key, required this.session});

  @override
  ConsumerState<GamePlayScreen> createState() => _GamePlayScreenState();
}

class _GamePlayScreenState extends ConsumerState<GamePlayScreen> {
  int _index = 0;
  final List<Map<String, dynamic>> _answers = [];
  bool _submitting = false;
  SessionResultModel? _result;
  String? _error;

  Future<void> _recordAnswer({String? answer, int? rating, int? timeMs}) async {
    final q = widget.session.questions[_index];
    _answers.add({
      'itemId': q.itemId,
      if (answer != null) 'answer': answer,
      if (rating != null) 'rating': rating,
      if (timeMs != null) 'timeMs': timeMs,
    });

    if (_index + 1 < widget.session.questions.length) {
      setState(() => _index++);
      return;
    }

    await _finish();
  }

  Future<void> _finish() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(gameApiProvider)
          .completeSession(widget.session.sessionId, _answers);
      if (!mounted) return;
      setState(() {
        _result = res;
        _submitting = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.session;
    final cs = Theme.of(context).colorScheme;

    if (_submitting) {
      return Scaffold(
        appBar: AppBar(title: Text(gameModeLabel(s.mode))),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_error != null) {
      return Scaffold(
        appBar: AppBar(title: Text(gameModeLabel(s.mode))),
        body: ErrorView(message: _error!, onRetry: _finish),
      );
    }

    if (_result != null) {
      final r = _result!;
      final passed = r.passed;
      return Scaffold(
        appBar: AppBar(title: const Text('Sonuç')),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              color: cs.primaryContainer.withOpacity(0.5),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(
                      passed == false
                          ? Icons.refresh_rounded
                          : Icons.emoji_events_rounded,
                      size: 56,
                      color: passed == false ? cs.error : Colors.amber.shade700,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      '%${r.successPercent.toStringAsFixed(0)}',
                      style: Theme.of(context)
                          .textTheme
                          .displaySmall
                          ?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 4),
                    Text('${r.correctCount} / ${r.itemCount} doğru'),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      children: [
                        Chip(
                          avatar: const Icon(Icons.bolt_rounded, size: 18),
                          label: Text('+${r.xp} XP'),
                        ),
                        Chip(
                          avatar: const Icon(Icons.star_rounded, size: 18),
                          label: Text('${r.score} puan'),
                        ),
                        if (passed != null)
                          Chip(
                            label: Text(passed ? 'Geçti' : 'Tekrar Dene'),
                            backgroundColor: passed
                                ? Colors.green.withOpacity(0.2)
                                : cs.errorContainer,
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Soru Özeti',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            ...r.items.map((item) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Card(
                  child: ListTile(
                    leading: Icon(
                      item.isCorrect
                          ? Icons.check_circle_rounded
                          : Icons.cancel_rounded,
                      color: item.isCorrect ? Colors.green : cs.error,
                    ),
                    title: DirectionalLanguageText(
                      item.correctAnswer,
                      lang: s.language,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (!item.isCorrect &&
                            item.yourAnswer != null &&
                            item.yourAnswer!.isNotEmpty)
                          Text('Senin cevabın: ${item.yourAnswer}'),
                        if (item.explanation != null &&
                            item.explanation!.isNotEmpty)
                          Text(item.explanation!),
                      ],
                    ),
                  ),
                ),
              );
            }),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Tamamla'),
            ),
          ],
        ),
      );
    }

    final total = s.questions.length;
    final q = s.questions[_index];

    Widget body = switch (s.mode) {
      'Flashcards' => FlashcardsView(
          question: q,
          language: s.language,
          onAnswer: _recordAnswer,
        ),
      'MatchBlitz' => MatchBlitzView(
          question: q,
          language: s.language,
          onAnswer: _recordAnswer,
        ),
      'SentenceBuilder' => SentenceBuilderView(
          question: q,
          language: s.language,
          onAnswer: _recordAnswer,
        ),
      'Cloze' => ClozeView(
          question: q,
          language: s.language,
          onAnswer: _recordAnswer,
        ),
      'Listening' => ListeningView(
          question: q,
          language: s.language,
          onAnswer: _recordAnswer,
        ),
      _ => EmptyView(title: 'Bilinmeyen oyun modu: ${s.mode}'),
    };

    return Scaffold(
      appBar: AppBar(
        title: Text('${gameModeLabel(s.mode)} (${_index + 1}/$total)'),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: (_index + 1) / total,
                  minHeight: 8,
                ),
              ),
              const SizedBox(height: 16),
              Expanded(child: body),
            ],
          ),
        ),
      ),
    );
  }
}
