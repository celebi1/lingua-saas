import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:go_router/go_router.dart';
import 'package:just_audio/just_audio.dart';

import 'api_client.dart';
import 'auth_provider.dart';
import 'config.dart';
import 'lesson_countdown_service.dart';
import 'models.dart';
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
    final canEditPreferences = role == 'Student' ||
        role == 'Parent' ||
        role == 'Teacher' ||
        role == 'Director';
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
        if (canEditPreferences)
          IconButton(
            tooltip: 'Bildirim Tercihleri',
            icon: const Icon(Icons.tune_rounded),
            onPressed: () => showPreferencesDialog(context, ref),
          ),
        IconButton(
          tooltip: 'Şifre Değiştir',
          icon: const Icon(Icons.key_rounded),
          onPressed: () => showChangePasswordDialog(context, ref),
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

Future<void> showPreferencesDialog(
  BuildContext context,
  WidgetRef ref,
) async {
  final user = ref.read(authProvider).user;
  if (user == null) return;
  final dio = ref.read(dioProvider);
  final notifier = ref.read(authProvider.notifier);
  final updated = await showDialog<UserModel>(
    context: context,
    barrierDismissible: false,
    builder: (_) => _PreferencesDialog(dio: dio, user: user),
  );
  if (updated != null) {
    notifier.updateUser(updated);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Bildirim tercihleri kaydedildi.')),
      );
    }
  }
}

class _PreferencesDialog extends StatefulWidget {
  final Dio dio;
  final UserModel user;

  const _PreferencesDialog({required this.dio, required this.user});

  @override
  State<_PreferencesDialog> createState() => _PreferencesDialogState();
}

class _PreferencesDialogState extends State<_PreferencesDialog> {
  late final TextEditingController _phoneCtrl;
  late bool _smsOptIn;
  late bool _emailOptIn;
  late bool _pushOptIn;
  bool _countdownEnabled = false;
  bool _countdownLoading = false;
  bool _submitting = false;
  String? _error;

  bool get _supportsCountdown =>
      widget.user.isStudent || widget.user.isTeacher;

  @override
  void initState() {
    super.initState();
    _phoneCtrl = TextEditingController(text: widget.user.phone ?? '');
    _smsOptIn = widget.user.smsOptIn;
    _emailOptIn = widget.user.emailOptIn;
    _pushOptIn = widget.user.pushOptIn;
    if (_supportsCountdown) {
      _loadCountdownPref();
    }
  }

  Future<void> _loadCountdownPref() async {
    setState(() => _countdownLoading = true);
    final enabled = await LessonCountdownService.isEnabled();
    if (!mounted) return;
    setState(() {
      _countdownEnabled = enabled;
      _countdownLoading = false;
    });
  }

  Future<void> _toggleCountdown(bool value) async {
    setState(() {
      _countdownEnabled = value;
      _countdownLoading = true;
    });
    await LessonCountdownService.setEnabled(value, widget.dio);
    if (!mounted) return;
    setState(() => _countdownLoading = false);
  }

  @override
  void dispose() {
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    final phone = _phoneCtrl.text.trim();
    try {
      final res = await widget.dio.put(
        '/auth/me/preferences',
        data: {
          'phoneNumber': phone.isEmpty ? null : phone,
          'smsOptIn': _smsOptIn,
          'emailOptIn': _emailOptIn,
          'pushOptIn': _pushOptIn,
        },
      );
      final updated = UserModel.fromJson(res.data as Map<String, dynamic>);
      if (!mounted) return;
      Navigator.of(context).pop(updated);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = extractError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return AlertDialog(
      title: const Text('Bildirim Tercihleri'),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 400),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_error != null) ...[
                Container(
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
                const SizedBox(height: 12),
              ],
              TextField(
                controller: _phoneCtrl,
                keyboardType: TextInputType.phone,
                textInputAction: TextInputAction.done,
                enabled: !_submitting,
                decoration: const InputDecoration(
                  labelText: 'Telefon',
                  prefixIcon: Icon(Icons.phone_outlined),
                ),
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('SMS Bildirimleri'),
                value: _smsOptIn,
                onChanged: _submitting
                    ? null
                    : (v) => setState(() => _smsOptIn = v),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('E-posta Bildirimleri'),
                value: _emailOptIn,
                onChanged: _submitting
                    ? null
                    : (v) => setState(() => _emailOptIn = v),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Push Bildirimleri'),
                value: _pushOptIn,
                onChanged: _submitting
                    ? null
                    : (v) => setState(() => _pushOptIn = v),
              ),
              if (_supportsCountdown) ...[
                const Divider(height: 16),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Canlı Ders Geri Sayım Bildirimi'),
                  value: _countdownEnabled,
                  onChanged: (_submitting || _countdownLoading)
                      ? null
                      : _toggleCountdown,
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(),
          child: const Text('Vazgeç'),
        ),
        FilledButton(
          onPressed: _submitting ? null : _submit,
          child: _submitting
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Kaydet'),
        ),
      ],
    );
  }
}

Future<void> showChangePasswordDialog(
  BuildContext context,
  WidgetRef ref,
) async {
  final dio = ref.read(dioProvider);
  final changed = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (_) => _ChangePasswordDialog(dio: dio),
  );
  if (changed == true && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Şifreniz başarıyla değiştirildi.')),
    );
  }
}

class _ChangePasswordDialog extends StatefulWidget {
  final Dio dio;

  const _ChangePasswordDialog({required this.dio});

  @override
  State<_ChangePasswordDialog> createState() => _ChangePasswordDialogState();
}

class _ChangePasswordDialogState extends State<_ChangePasswordDialog> {
  final _formKey = GlobalKey<FormState>();
  final _currentCtrl = TextEditingController();
  final _newCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  bool _obscureCurrent = true;
  bool _obscureNew = true;
  bool _obscureConfirm = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _currentCtrl.dispose();
    _newCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await widget.dio.post(
        '/auth/change-password',
        data: {
          'currentPassword': _currentCtrl.text,
          'newPassword': _newCtrl.text,
        },
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = extractError(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return AlertDialog(
      title: const Text('Şifre Değiştir'),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 400),
        child: SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null) ...[
                  Container(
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
                  const SizedBox(height: 12),
                ],
                TextFormField(
                  controller: _currentCtrl,
                  obscureText: _obscureCurrent,
                  textInputAction: TextInputAction.next,
                  enabled: !_submitting,
                  decoration: InputDecoration(
                    labelText: 'Mevcut Şifre',
                    prefixIcon: const Icon(Icons.lock_outline),
                    suffixIcon: IconButton(
                      icon: Icon(_obscureCurrent
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined),
                      onPressed: () =>
                          setState(() => _obscureCurrent = !_obscureCurrent),
                    ),
                  ),
                  validator: (v) {
                    if (v == null || v.isEmpty) {
                      return 'Mevcut şifre gerekli.';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _newCtrl,
                  obscureText: _obscureNew,
                  textInputAction: TextInputAction.next,
                  enabled: !_submitting,
                  decoration: InputDecoration(
                    labelText: 'Yeni Şifre',
                    prefixIcon: const Icon(Icons.lock_reset_outlined),
                    suffixIcon: IconButton(
                      icon: Icon(_obscureNew
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined),
                      onPressed: () =>
                          setState(() => _obscureNew = !_obscureNew),
                    ),
                  ),
                  validator: (v) {
                    if (v == null || v.length < 6) {
                      return 'Yeni şifre en az 6 karakter olmalı.';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _confirmCtrl,
                  obscureText: _obscureConfirm,
                  textInputAction: TextInputAction.done,
                  enabled: !_submitting,
                  onFieldSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    labelText: 'Yeni Şifre (Tekrar)',
                    prefixIcon: const Icon(Icons.lock_reset_outlined),
                    suffixIcon: IconButton(
                      icon: Icon(_obscureConfirm
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined),
                      onPressed: () =>
                          setState(() => _obscureConfirm = !_obscureConfirm),
                    ),
                  ),
                  validator: (v) {
                    if (v != _newCtrl.text) {
                      return 'Şifreler eşleşmiyor.';
                    }
                    return null;
                  },
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(false),
          child: const Text('Vazgeç'),
        ),
        FilledButton(
          onPressed: _submitting ? null : _submit,
          child: _submitting
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Güncelle'),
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
