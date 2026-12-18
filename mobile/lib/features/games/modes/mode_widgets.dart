import 'dart:async';

import 'package:flutter/material.dart';

import '../../../core/models.dart';
import '../../../core/widgets.dart';

typedef AnswerCallback = void Function({
  String? answer,
  int? rating,
  int? timeMs,
});

/// 1. Flashcards: tap to flip, swipe or rate 1-5.
class FlashcardsView extends StatefulWidget {
  final GameQuestionModel question;
  final String language;
  final AnswerCallback onAnswer;

  const FlashcardsView({
    super.key,
    required this.question,
    required this.language,
    required this.onAnswer,
  });

  @override
  State<FlashcardsView> createState() => _FlashcardsViewState();
}

class _FlashcardsViewState extends State<FlashcardsView> {
  bool _flipped = false;
  late DateTime _startedAt;

  @override
  void initState() {
    super.initState();
    _startedAt = DateTime.now();
  }

  @override
  void didUpdateWidget(covariant FlashcardsView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.question.itemId != widget.question.itemId) {
      _flipped = false;
      _startedAt = DateTime.now();
    }
  }

  void _rate(int rating) {
    final elapsed = DateTime.now().difference(_startedAt).inMilliseconds;
    widget.onAnswer(rating: rating, timeMs: elapsed);
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.question;
    final cs = Theme.of(context).colorScheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: GestureDetector(
            onTap: () => setState(() => _flipped = !_flipped),
            onHorizontalDragEnd: (details) {
              if (!_flipped) return;
              final v = details.primaryVelocity ?? 0;
              if (v > 250) {
                _rate(4);
              } else if (v < -250) {
                _rate(1);
              }
            },
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 220),
              child: Card(
                key: ValueKey('${q.itemId}_$_flipped'),
                color: _flipped ? cs.primaryContainer.withOpacity(0.45) : null,
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      if (!_flipped) ...[
                        if (q.grammarTag != null && q.grammarTag!.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Chip(label: Text(q.grammarTag!)),
                          ),
                        DirectionalLanguageText(
                          q.prompt ?? '',
                          isRtl: q.isRtl,
                          lang: widget.language,
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .headlineMedium
                              ?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 16),
                        AudioPlayButton(
                          url: q.audioUrl,
                          ttsText: q.prompt,
                          lang: widget.language,
                        ),
                        const SizedBox(height: 24),
                        Text(
                          'Çevirmek için karta dokunun',
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: cs.onSurfaceVariant),
                        ),
                      ] else ...[
                        Text(
                          q.back ?? '',
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .headlineSmall
                              ?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        if (q.hint != null && q.hint!.isNotEmpty) ...[
                          const SizedBox(height: 16),
                          DirectionalLanguageText(
                            q.hint!,
                            isRtl: q.isRtl,
                            lang: widget.language,
                            textAlign: TextAlign.center,
                            style: Theme.of(context)
                                .textTheme
                                .bodyLarge
                                ?.copyWith(color: cs.onSurfaceVariant),
                          ),
                        ],
                        const SizedBox(height: 16),
                        Text(
                          'Sola kaydır: Bilmedim  •  Sağa kaydır: Bildim',
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: cs.onSurfaceVariant),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),
        if (!_flipped)
          FilledButton(
            onPressed: () => setState(() => _flipped = true),
            child: const Text('Cevabı Göster'),
          )
        else ...[
          Text(
            'Ne kadar iyi bildin? (1 - 5)',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.labelMedium,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              _RatingBtn(label: '1\nHiç', color: cs.error, onTap: () => _rate(1)),
              const SizedBox(width: 6),
              _RatingBtn(label: '2\nZor', color: Colors.deepOrange, onTap: () => _rate(2)),
              const SizedBox(width: 6),
              _RatingBtn(label: '3\nOrta', color: Colors.amber.shade700, onTap: () => _rate(3)),
              const SizedBox(width: 6),
              _RatingBtn(label: '4\nİyi', color: Colors.lightGreen.shade700, onTap: () => _rate(4)),
              const SizedBox(width: 6),
              _RatingBtn(label: '5\nKolay', color: Colors.green, onTap: () => _rate(5)),
            ],
          ),
        ],
      ],
    );
  }
}

class _RatingBtn extends StatelessWidget {
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _RatingBtn({
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
        ),
        onPressed: onTap,
        child: Text(
          label,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, height: 1.2),
        ),
      ),
    );
  }
}

/// 2. MatchBlitz: countdown timer + prompt + 4 option buttons.
class MatchBlitzView extends StatefulWidget {
  final GameQuestionModel question;
  final String language;
  final AnswerCallback onAnswer;

  const MatchBlitzView({
    super.key,
    required this.question,
    required this.language,
    required this.onAnswer,
  });

  @override
  State<MatchBlitzView> createState() => _MatchBlitzViewState();
}

class _MatchBlitzViewState extends State<MatchBlitzView> {
  static const int _limitSeconds = 15;
  int _remaining = _limitSeconds;
  Timer? _timer;
  late DateTime _startedAt;

  @override
  void initState() {
    super.initState();
    _reset();
  }

  @override
  void didUpdateWidget(covariant MatchBlitzView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.question.itemId != widget.question.itemId) {
      _reset();
    }
  }

  void _reset() {
    _timer?.cancel();
    _remaining = _limitSeconds;
    _startedAt = DateTime.now();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      if (_remaining <= 1) {
        t.cancel();
        widget.onAnswer(answer: '', timeMs: _limitSeconds * 1000);
      } else {
        setState(() => _remaining--);
      }
    });
  }

  void _pick(String option) {
    _timer?.cancel();
    final elapsed = DateTime.now().difference(_startedAt).inMilliseconds;
    widget.onAnswer(answer: option, timeMs: elapsed);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.question;
    final cs = Theme.of(context).colorScheme;
    final urgent = _remaining <= 5;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.timer_outlined,
                color: urgent ? cs.error : cs.primary, size: 20),
            const SizedBox(width: 6),
            Text(
              '$_remaining sn',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    color: urgent ? cs.error : cs.primary,
                    fontWeight: FontWeight.bold,
                  ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 20),
            child: Column(
              children: [
                if (q.grammarTag != null && q.grammarTag!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Chip(label: Text(q.grammarTag!)),
                  ),
                DirectionalLanguageText(
                  q.prompt ?? '',
                  isRtl: q.isRtl,
                  lang: widget.language,
                  textAlign: TextAlign.center,
                  style: Theme.of(context)
                      .textTheme
                      .headlineSmall
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                AudioPlayButton(
                  url: q.audioUrl,
                  ttsText: q.prompt,
                  lang: widget.language,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        Expanded(
          child: ListView.separated(
            itemCount: q.options.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (_, i) {
              final opt = q.options[i];
              return OutlinedButton(
                style: OutlinedButton.styleFrom(
                  padding:
                      const EdgeInsets.symmetric(vertical: 16, horizontal: 16),
                  alignment: Alignment.centerLeft,
                ),
                onPressed: () => _pick(opt),
                child: Text(opt, style: Theme.of(context).textTheme.bodyLarge),
              );
            },
          ),
        ),
      ],
    );
  }
}

/// 3. SentenceBuilder: tap shuffled chips to assemble a sentence.
class SentenceBuilderView extends StatefulWidget {
  final GameQuestionModel question;
  final String language;
  final AnswerCallback onAnswer;

  const SentenceBuilderView({
    super.key,
    required this.question,
    required this.language,
    required this.onAnswer,
  });

  @override
  State<SentenceBuilderView> createState() => _SentenceBuilderViewState();
}

class _SentenceBuilderViewState extends State<SentenceBuilderView> {
  final List<int> _selectedIndices = [];
  late DateTime _startedAt;

  @override
  void initState() {
    super.initState();
    _startedAt = DateTime.now();
  }

  @override
  void didUpdateWidget(covariant SentenceBuilderView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.question.itemId != widget.question.itemId) {
      _selectedIndices.clear();
      _startedAt = DateTime.now();
    }
  }

  void _submit() {
    final sentence =
        _selectedIndices.map((i) => widget.question.tokens[i]).join(' ');
    final elapsed = DateTime.now().difference(_startedAt).inMilliseconds;
    widget.onAnswer(answer: sentence, timeMs: elapsed);
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.question;
    final cs = Theme.of(context).colorScheme;
    final isRtl = q.isRtl || widget.language.toUpperCase() == 'AR';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (q.translationTr != null && q.translationTr!.isNotEmpty) ...[
          Text(
            q.translationTr!,
            textAlign: TextAlign.center,
            style: Theme.of(context)
                .textTheme
                .titleLarge
                ?.copyWith(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 16),
        ],
        Container(
          constraints: const BoxConstraints(minHeight: 110),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: cs.surfaceContainerHigh,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: cs.outlineVariant),
          ),
          child: _selectedIndices.isEmpty
              ? Center(
                  child: Text(
                    'Aşağıdaki kelimelere dokunarak cümleyi kurun',
                    style: TextStyle(color: cs.onSurfaceVariant),
                  ),
                )
              : Directionality(
                  textDirection: isRtl ? TextDirection.rtl : TextDirection.ltr,
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _selectedIndices.map((idx) {
                      return InputChip(
                        label: Text(q.tokens[idx]),
                        onPressed: () {
                          setState(() => _selectedIndices.remove(idx));
                        },
                      );
                    }).toList(),
                  ),
                ),
        ),
        const SizedBox(height: 20),
        Expanded(
          child: SingleChildScrollView(
            child: Directionality(
              textDirection: isRtl ? TextDirection.rtl : TextDirection.ltr,
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                alignment: WrapAlignment.center,
                children: List.generate(q.tokens.length, (i) {
                  final used = _selectedIndices.contains(i);
                  return ActionChip(
                    label: Text(
                      q.tokens[i],
                      style: TextStyle(
                        color: used ? cs.outline : null,
                      ),
                    ),
                    backgroundColor: used ? cs.surfaceContainerHighest : null,
                    onPressed: used
                        ? null
                        : () => setState(() => _selectedIndices.add(i)),
                  );
                }),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            if (_selectedIndices.isNotEmpty) ...[
              OutlinedButton(
                onPressed: () => setState(_selectedIndices.clear),
                child: const Text('Temizle'),
              ),
              const SizedBox(width: 10),
            ],
            Expanded(
              child: FilledButton(
                onPressed: _selectedIndices.isEmpty ? null : _submit,
                child: const Text('Onayla'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// 4. Cloze: sentence with highlighted blank + option chips.
class ClozeView extends StatefulWidget {
  final GameQuestionModel question;
  final String language;
  final AnswerCallback onAnswer;

  const ClozeView({
    super.key,
    required this.question,
    required this.language,
    required this.onAnswer,
  });

  @override
  State<ClozeView> createState() => _ClozeViewState();
}

class _ClozeViewState extends State<ClozeView> {
  String? _selected;
  late DateTime _startedAt;

  @override
  void initState() {
    super.initState();
    _startedAt = DateTime.now();
  }

  @override
  void didUpdateWidget(covariant ClozeView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.question.itemId != widget.question.itemId) {
      _selected = null;
      _startedAt = DateTime.now();
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.question;
    final cs = Theme.of(context).colorScheme;
    final isRtl = q.isRtl || widget.language.toUpperCase() == 'AR';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                Directionality(
                  textDirection: isRtl ? TextDirection.rtl : TextDirection.ltr,
                  child: Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 6,
                    runSpacing: 8,
                    children: List.generate(q.tokens.length, (i) {
                      final isBlank =
                          i == q.blankIndex || q.tokens[i] == '___';
                      if (!isBlank) {
                        return Text(
                          q.tokens[i],
                          style: Theme.of(context).textTheme.headlineSmall,
                        );
                      }
                      return Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 6),
                        decoration: BoxDecoration(
                          color: _selected != null
                              ? cs.primaryContainer
                              : cs.secondaryContainer,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: cs.primary, width: 1.5),
                        ),
                        child: Text(
                          _selected ?? '______',
                          style: Theme.of(context)
                              .textTheme
                              .titleLarge
                              ?.copyWith(
                                color: cs.onPrimaryContainer,
                                fontWeight: FontWeight.bold,
                              ),
                        ),
                      );
                    }),
                  ),
                ),
                if (q.translationTr != null && q.translationTr!.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  Text(
                    q.translationTr!,
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .bodyMedium
                        ?.copyWith(color: cs.onSurfaceVariant),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 10,
          runSpacing: 10,
          children: q.options.map((opt) {
            return ChoiceChip(
              label: DirectionalLanguageText(
                opt,
                isRtl: q.isRtl,
                lang: widget.language,
                style: Theme.of(context).textTheme.titleMedium,
              ),
              selected: _selected == opt,
              onSelected: (_) => setState(() => _selected = opt),
            );
          }).toList(),
        ),
        const Spacer(),
        FilledButton(
          onPressed: _selected == null
              ? null
              : () {
                  final elapsed =
                      DateTime.now().difference(_startedAt).inMilliseconds;
                  widget.onAnswer(answer: _selected, timeMs: elapsed);
                },
          child: const Text('Onayla'),
        ),
      ],
    );
  }
}

/// 5. Listening: big AudioPlayButton (or TTS text hint fallback) + 4 options.
class ListeningView extends StatefulWidget {
  final GameQuestionModel question;
  final String language;
  final AnswerCallback onAnswer;

  const ListeningView({
    super.key,
    required this.question,
    required this.language,
    required this.onAnswer,
  });

  @override
  State<ListeningView> createState() => _ListeningViewState();
}

class _ListeningViewState extends State<ListeningView> {
  bool _showHint = false;
  late DateTime _startedAt;

  @override
  void initState() {
    super.initState();
    _startedAt = DateTime.now();
  }

  @override
  void didUpdateWidget(covariant ListeningView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.question.itemId != widget.question.itemId) {
      _showHint = false;
      _startedAt = DateTime.now();
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.question;
    final cs = Theme.of(context).colorScheme;
    final hasAudio = q.audioUrl != null && q.audioUrl!.trim().isNotEmpty;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 20),
            child: Column(
              children: [
                if (hasAudio || (q.ttsText != null && q.ttsText!.isNotEmpty)) ...[
                  AudioPlayButton(
                    url: q.audioUrl,
                    ttsText: q.ttsText,
                    lang: widget.language,
                    large: true,
                  ),
                  const SizedBox(height: 12),
                  Text(hasAudio
                      ? 'Ses kaydını dinleyip doğru kelimeyi seçin'
                      : 'Telaffuzu dinleyip doğru kelimeyi seçin (TTS)'),
                ] else ...[
                  Icon(Icons.volume_off_rounded,
                      size: 40, color: cs.onSurfaceVariant),
                  const SizedBox(height: 8),
                  Text(
                    'Bu öğe için ses dosyası yok',
                    style: TextStyle(color: cs.onSurfaceVariant),
                  ),
                ],
                if (q.ttsText != null && q.ttsText!.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  if (_showHint || !hasAudio)
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 8),
                      decoration: BoxDecoration(
                        color: cs.secondaryContainer,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: DirectionalLanguageText(
                        q.ttsText!,
                        isRtl: q.isRtl,
                        lang: widget.language,
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    )
                  else
                    TextButton(
                      onPressed: () => setState(() => _showHint = true),
                      child: const Text('Metin ipucunu göster'),
                    ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        Expanded(
          child: ListView.separated(
            itemCount: q.options.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (_, i) {
              final opt = q.options[i];
              return OutlinedButton(
                style: OutlinedButton.styleFrom(
                  padding:
                      const EdgeInsets.symmetric(vertical: 16, horizontal: 16),
                ),
                onPressed: () {
                  final elapsed =
                      DateTime.now().difference(_startedAt).inMilliseconds;
                  widget.onAnswer(answer: opt, timeMs: elapsed);
                },
                child: DirectionalLanguageText(
                  opt,
                  isRtl: q.isRtl,
                  lang: widget.language,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
