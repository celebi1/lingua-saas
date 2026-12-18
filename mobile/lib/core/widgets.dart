import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:go_router/go_router.dart';
import 'package:just_audio/just_audio.dart';

import 'auth_provider.dart';
import 'config.dart';
import 'theme.dart';

class DirectionalLanguageText extends StatelessWidget {
  final String text;
  final bool isRtl;
  final String? lang;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int? maxLines;
  final TextOverflow? overflow;

  const DirectionalLanguageText(
    this.text, {
    super.key,
    this.isRtl = false,
    this.lang,
    this.style,
    this.textAlign,
    this.maxLines,
    this.overflow,
  });

  bool get _useRtl => isRtl || (lang?.toUpperCase() == 'AR');

  @override
  Widget build(BuildContext context) {
    final child = Text(
      text,
      style: style,
      textAlign: textAlign ?? (_useRtl ? TextAlign.right : TextAlign.left),
      maxLines: maxLines,
      overflow: overflow,
    );
    if (!_useRtl) return child;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: child,
    );
  }
}

const _ttsLocales = <String, String>{
  'EN': 'en-US',
  'DE': 'de-DE',
  'FR': 'fr-FR',
  'RU': 'ru-RU',
  'AR': 'ar-SA',
  'ES': 'es-ES',
};

class AudioPlayButton extends StatefulWidget {
  final String? url;
  /// Optional fallback text spoken via on-device TTS when [url] is empty or fails.
  final String? ttsText;
  /// Target language code (EN, DE, FR, RU, AR, ES) for on-device TTS fallback.
  final String? lang;
  final String? label;
  final bool large;

  const AudioPlayButton({
    super.key,
    required this.url,
    this.ttsText,
    this.lang,
    this.label,
    this.large = false,
  });

  @override
  State<AudioPlayButton> createState() => _AudioPlayButtonState();
}

class _AudioPlayButtonState extends State<AudioPlayButton> {
  AudioPlayer? _player;
  FlutterTts? _tts;
  StreamSubscription<PlayerState>? _sub;
  bool _loading = false;
  bool _playing = false;
  bool _speakingTts = false;
  String? _loadedUrl;

  bool get _hasTts => widget.ttsText != null && widget.ttsText!.trim().isNotEmpty;
  bool get _isActive => _playing || _speakingTts;

  Future<void> _speakFallback() async {
    if (!_hasTts) return;
    try {
      _tts ??= FlutterTts()
        ..setCompletionHandler(() {
          if (mounted) setState(() => _speakingTts = false);
        })
        ..setCancelHandler(() {
          if (mounted) setState(() => _speakingTts = false);
        })
        ..setErrorHandler((_) {
          if (mounted) setState(() => _speakingTts = false);
        });
      final locale = _ttsLocales[(widget.lang ?? 'EN').toUpperCase()] ?? 'en-US';
      await _tts!.setLanguage(locale);
      if (mounted) setState(() => _speakingTts = true);
      await _tts!.speak(widget.ttsText!.trim());
    } catch (_) {
      if (mounted) setState(() => _speakingTts = false);
    }
  }

  Future<void> _toggle() async {
    if (_speakingTts) {
      await _tts?.stop();
      if (mounted) setState(() => _speakingTts = false);
      return;
    }

    final resolved = mediaUrl(widget.url);
    if (resolved == null) {
      await _speakFallback();
      return;
    }

    try {
      _player ??= AudioPlayer();
      _sub ??= _player!.playerStateStream.listen((st) {
        if (!mounted) return;
        final done = st.processingState == ProcessingState.completed;
        setState(() {
          _loading = st.processingState == ProcessingState.loading ||
              st.processingState == ProcessingState.buffering;
          _playing = st.playing && !done;
        });
        if (done) {
          _player?.seek(Duration.zero);
          _player?.pause();
        }
      });

      if (_playing) {
        await _player!.pause();
        return;
      }

      if (_loadedUrl != resolved) {
        setState(() => _loading = true);
        await _player!.setUrl(resolved);
        _loadedUrl = resolved;
      }
      await _player!.play();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _playing = false;
      });
      if (_hasTts) {
        await _speakFallback();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Ses dosyası oynatılamadı.')),
        );
      }
    }
  }

  @override
  void didUpdateWidget(covariant AudioPlayButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url || oldWidget.ttsText != widget.ttsText) {
      _player?.stop();
      _tts?.stop();
      _loadedUrl = null;
      _playing = false;
      _speakingTts = false;
      _loading = false;
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _player?.dispose();
    _tts?.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (mediaUrl(widget.url) == null && !_hasTts) return const SizedBox.shrink();

    final icon = _loading
        ? SizedBox(
            width: widget.large ? 28 : 18,
            height: widget.large ? 28 : 18,
            child: const CircularProgressIndicator(strokeWidth: 2),
          )
        : Icon(
            _isActive ? Icons.pause_rounded : Icons.volume_up_rounded,
            size: widget.large ? 34 : 22,
          );

    if (widget.label != null) {
      return OutlinedButton.icon(
        onPressed: _loading ? null : _toggle,
        icon: icon,
        label: Text(_isActive ? 'Durdur' : widget.label!),
      );
    }

    if (widget.large) {
      return IconButton.filledTonal(
        onPressed: _loading ? null : _toggle,
        icon: icon,
        iconSize: 34,
        padding: const EdgeInsets.all(20),
        tooltip: _playing ? 'Duraklat' : 'Dinle',
      );
    }

    return IconButton.filledTonal(
      onPressed: _loading ? null : _toggle,
      icon: icon,
      tooltip: _playing ? 'Duraklat' : 'Dinle',
    );
  }
}

class EmptyView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? action;

  const EmptyView({
    super.key,
    this.icon = Icons.inbox_outlined,
    required this.title,
    this.subtitle,
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 52, color: cs.outline),
            const SizedBox(height: 12),
            Text(
              title,
              style: Theme.of(context).textTheme.titleMedium,
              textAlign: TextAlign.center,
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 6),
              Text(
                subtitle!,
                style: Theme.of(context)
                    .textTheme
                    .bodyMedium
                    ?.copyWith(color: cs.onSurfaceVariant),
                textAlign: TextAlign.center,
              ),
            ],
            if (action != null) ...[
              const SizedBox(height: 16),
              action!,
            ],
          ],
        ),
      ),
    );
  }
}

class ErrorView extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;

  const ErrorView({super.key, required this.message, this.onRetry});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline_rounded, size: 48, color: cs.error),
            const SizedBox(height: 12),
            Text(
              message,
              style: Theme.of(context).textTheme.bodyLarge,
              textAlign: TextAlign.center,
            ),
            if (onRetry != null) ...[
              const SizedBox(height: 16),
              FilledButton.tonalIcon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Tekrar Dene'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class BrandTitle extends ConsumerWidget {
  final String title;
  final double logoSize;

  const BrandTitle({
    super.key,
    required this.title,
    this.logoSize = 26,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final branding = ref.watch(brandingProvider);
    final resolvedLogo = mediaUrl(branding?.logoUrl);

    if (resolvedLogo == null) {
      return Text(title, overflow: TextOverflow.ellipsis);
    }

    final cs = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: CachedNetworkImage(
            imageUrl: resolvedLogo,
            width: logoSize,
            height: logoSize,
            fit: BoxFit.cover,
            placeholder: (_, __) => Container(
              width: logoSize,
              height: logoSize,
              color: cs.primaryContainer,
              child: Icon(
                Icons.school_rounded,
                size: logoSize * 0.6,
                color: cs.onPrimaryContainer,
              ),
            ),
            errorWidget: (_, __, ___) => const SizedBox.shrink(),
          ),
        ),
        const SizedBox(width: 10),
        Flexible(
          child: Text(title, overflow: TextOverflow.ellipsis),
        ),
      ],
    );
  }
}

class AppBarActions extends ConsumerWidget {
  final bool showScheduleAction;
  final bool showDocumentsAction;

  const AppBarActions({
    super.key,
    this.showScheduleAction = true,
    this.showDocumentsAction = true,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    final isDark = mode == ThemeMode.dark;
    final role = ref.watch(
      authProvider.select((a) => a.user?.role),
    );
    final isTeacher = role == 'Teacher';
    final isStudentOrParent = role == 'Student' || role == 'Parent';
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (isStudentOrParent && showDocumentsAction)
          IconButton(
            tooltip: 'Belgeler / Karne',
            icon: const Icon(Icons.workspace_premium_rounded),
            onPressed: () => context.push(
              role == 'Student' ? '/student/documents' : '/parent/documents',
            ),
          ),
        if (isTeacher && showScheduleAction)
          IconButton(
            tooltip: 'Ders Programı',
            icon: const Icon(Icons.calendar_view_week_rounded),
            onPressed: () => context.push('/teacher/schedule'),
          ),
        IconButton(
          tooltip: isDark ? 'Açık Tema' : 'Koyu Tema',
          icon: Icon(
            isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
          ),
          onPressed: () {
            ref.read(themeModeProvider.notifier).state =
                isDark ? ThemeMode.light : ThemeMode.dark;
          },
        ),
        IconButton(
          tooltip: 'Çıkış Yap',
          icon: const Icon(Icons.logout_rounded),
          onPressed: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('Çıkış Yap'),
                content: const Text('Oturumunuzu kapatmak istiyor musunuz?'),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(ctx, false),
                    child: const Text('Vazgeç'),
                  ),
                  FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: const Text('Çıkış Yap'),
                  ),
                ],
              ),
            );
            if (ok == true) {
              await ref.read(authProvider.notifier).logout();
            }
          },
        ),
      ],
    );
  }
}

String roleLabel(String role) => switch (role) {
      'Student' => 'Öğrenci',
      'Parent' => 'Veli',
      'Teacher' => 'Öğretmen',
      'Director' => 'Müdür',
      'SuperAdmin' => 'Süper Admin',
      _ => role,
    };

String gameModeLabel(String mode) => switch (mode) {
      'Flashcards' => 'Kelime Kartları',
      'MatchBlitz' => 'Hızlı Eşleştirme',
      'SentenceBuilder' => 'Cümle Kurma',
      'Cloze' => 'Boşluk Doldurma',
      'Listening' => 'Dinleme',
      _ => mode,
    };

IconData gameModeIcon(String mode) => switch (mode) {
      'Flashcards' => Icons.style_rounded,
      'MatchBlitz' => Icons.bolt_rounded,
      'SentenceBuilder' => Icons.reorder_rounded,
      'Cloze' => Icons.edit_note_rounded,
      'Listening' => Icons.headphones_rounded,
      _ => Icons.extension_rounded,
    };

String attendanceLabel(String status) => switch (status) {
      'Present' => 'Var',
      'Absent' => 'Yok',
      'Late' => 'Geç',
      'Excused' => 'İzinli',
      _ => status,
    };

Color attendanceColor(String status, ColorScheme cs) => switch (status) {
      'Present' => Colors.green,
      'Absent' => cs.error,
      'Late' => Colors.orange,
      'Excused' => Colors.blueGrey,
      _ => cs.outline,
    };

String appointmentStatusLabel(String status) => switch (status) {
      'Requested' => 'Bekliyor',
      'Approved' => 'Onaylandı',
      'Rejected' => 'Reddedildi',
      'Cancelled' => 'İptal',
      _ => status,
    };
