import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';

class GameWebViewScreen extends ConsumerStatefulWidget {
  final String gameType;
  final String title;
  final String lang;
  final String level;
  final int? unit;
  final String? classId;
  final String? wordSetId;
  final String? assignmentId;
  final String difficulty;
  final bool personalized;

  const GameWebViewScreen({
    super.key,
    required this.gameType,
    required this.title,
    this.lang = 'EN',
    this.level = 'A1',
    this.unit,
    this.classId,
    this.wordSetId,
    this.assignmentId,
    this.difficulty = 'Normal',
    this.personalized = false,
  });

  @override
  ConsumerState<GameWebViewScreen> createState() => _GameWebViewScreenState();
}

class _GameWebViewScreenState extends ConsumerState<GameWebViewScreen> {
  static const _bgColor = Color(0xFF020617);

  WebViewController? _controller;
  bool _loading = true;
  String? _error;
  bool _completed = false;
  bool _popped = false;
  Map<String, dynamic>? _lastResult;

  @override
  void initState() {
    super.initState();
    _initWebView();
  }

  Future<void> _initWebView() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    final token = await ref.read(tokenStorageProvider).readAccess();
    if (!mounted) return;

    if (token == null || token.trim().isEmpty) {
      setState(() {
        _loading = false;
        _error = 'Oturum bilgisi bulunamadı. Lütfen tekrar giriş yapın.';
      });
      return;
    }

    final base = webBaseUrl.endsWith('/')
        ? webBaseUrl.substring(0, webBaseUrl.length - 1)
        : webBaseUrl;
    final uri = Uri.parse('$base/embed/game/${widget.gameType}').replace(
      queryParameters: {
        'lang': widget.lang,
        'level': widget.level,
        if (widget.unit != null) 'unit': '${widget.unit}',
        'difficulty': widget.difficulty,
        if (widget.personalized) 'personalized': 'true',
        'token': token,
        if (widget.classId != null) 'classId': widget.classId!,
        if (widget.wordSetId != null) 'wordSetId': widget.wordSetId!,
        if (widget.assignmentId != null) 'assignmentId': widget.assignmentId!,
      },
    );

    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(_bgColor)
      ..addJavaScriptChannel(
        'LinguaMobileBridge',
        onMessageReceived: _handleBridgeMessage,
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) {
            if (!mounted) return;
            setState(() {
              _loading = true;
              _error = null;
            });
          },
          onPageFinished: (_) {
            if (!mounted) return;
            setState(() => _loading = false);
          },
          onWebResourceError: (WebResourceError error) {
            if (error.isForMainFrame == false) return;
            if (!mounted) return;
            setState(() {
              _loading = false;
              _error = error.description.isNotEmpty
                  ? error.description
                  : 'Oyun sayfası yüklenemedi.';
            });
          },
        ),
      )
      ..loadRequest(uri);

    setState(() => _controller = controller);
  }

  void _handleBridgeMessage(JavaScriptMessage msg) {
    if (!mounted) return;
    try {
      final decoded = jsonDecode(msg.message);
      if (decoded is! Map) return;
      final data = Map<String, dynamic>.from(decoded);
      final type = data['type']?.toString();

      if (type == 'GAME_COMPLETED') {
        final xp = data['xp'] ?? 0;
        final stars = data['stars'] ?? 0;
        final score = data['score'] ?? 0;
        _completed = true;
        _lastResult = {
          'xp': xp,
          'stars': stars,
          'score': score,
        };
        final r = _lastResult!;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            backgroundColor: const Color(0xFF059669),
            content: Text(
              '+${r['xp']} XP! ${r['stars']}⭐ (Skor: ${r['score']})',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        );
      } else if (type == 'GAME_EXIT') {
        _exit();
      }
    } catch (_) {
      // Ignore malformed bridge payloads.
    }
  }

  void _retry() {
    if (_controller != null) {
      setState(() {
        _loading = true;
        _error = null;
      });
      _controller!.reload();
    } else {
      _initWebView();
    }
  }

  void _exit() {
    if (_popped || !mounted) return;
    _popped = true;
    Navigator.of(context).pop(_completed);
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvoked: (didPop) {
        if (!didPop) _exit();
      },
      child: Scaffold(
        backgroundColor: _bgColor,
        body: SafeArea(
          child: Stack(
            children: [
              if (_error != null)
                _buildErrorView()
              else if (_controller != null)
                WebViewWidget(controller: _controller!),
              if (_loading && _error == null)
                Container(
                  color: _bgColor.withOpacity(0.85),
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const CircularProgressIndicator(color: Colors.white),
                        const SizedBox(height: 14),
                        Text(
                          '${widget.title} yükleniyor...',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              Positioned(
                top: 8,
                left: 8,
                child: Material(
                  color: Colors.black.withOpacity(0.45),
                  shape: const CircleBorder(),
                  child: IconButton(
                    tooltip: 'Çıkış',
                    icon: const Icon(
                      Icons.close_rounded,
                      color: Colors.white,
                      size: 20,
                    ),
                    onPressed: _exit,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildErrorView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.redAccent.withOpacity(0.15),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.wifi_off_rounded,
                color: Colors.redAccent,
                size: 40,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Oyun Yüklenemedi',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              _error ?? 'Beklenmeyen bir hata oluştu.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Colors.white.withOpacity(0.75),
                fontSize: 13,
              ),
            ),
            const SizedBox(height: 20),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: BorderSide(color: Colors.white.withOpacity(0.35)),
                  ),
                  onPressed: _exit,
                  child: const Text('Geri Dön'),
                ),
                const SizedBox(width: 12),
                FilledButton(
                  onPressed: _retry,
                  child: const Text('Tekrar Dene'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
