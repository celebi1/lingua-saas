import 'dart:async';

import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Top-level handler invoked when a push arrives while the app is terminated/backgrounded.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
  } catch (_) {
    // Missing google-services.json / GoogleService-Info.plist — safely ignored.
  }
}

/// Safe FCM wrapper. Never crashes when Firebase config files are not yet added.
class PushService {
  static bool _initialized = false;
  static bool get isInitialized => _initialized;

  static StreamSubscription<String>? _refreshSub;
  static StreamSubscription<RemoteMessage>? _fgSub;
  static StreamSubscription<RemoteMessage>? _tapSub;
  static String? _lastToken;

  static Future<void> initFirebase() async {
    if (_initialized || kIsWeb) return;
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
      _initialized = true;
    } catch (e) {
      debugPrint('Firebase init skipped (config missing or unavailable): $e');
      _initialized = false;
    }
  }

  static Future<void> registerToken(Dio dio) async {
    if (!_initialized) return;
    try {
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission(alert: true, badge: true, sound: true);
      final token = await fm.getToken();
      if (token != null && token.isNotEmpty) {
        await _sendToken(dio, token);
      }
      await _refreshSub?.cancel();
      _refreshSub = fm.onTokenRefresh.listen((t) => _sendToken(dio, t));
    } catch (e) {
      debugPrint('FCM token registration skipped: $e');
    }
  }

  static Future<void> _sendToken(Dio dio, String token) async {
    if (_lastToken == token) return;
    try {
      final platform = defaultTargetPlatform == TargetPlatform.iOS
          ? 'ios'
          : kIsWeb
              ? 'web'
              : 'android';
      await dio.post('/notifications/device-token', data: {
        'token': token,
        'platform': platform,
      });
      _lastToken = token;
    } catch (e) {
      debugPrint('FCM token backend upload failed: $e');
    }
  }

  static Future<void> unregisterToken(Dio dio) async {
    if (!_initialized || _lastToken == null) return;
    final token = _lastToken!;
    _lastToken = null;
    try {
      await _refreshSub?.cancel();
      _refreshSub = null;
      await dio.delete('/notifications/device-token', queryParameters: {'token': token});
    } catch (_) {
      // Best-effort cleanup on logout.
    }
  }

  static void bindListeners({
    required GoRouter router,
    required GlobalKey<ScaffoldMessengerState> messengerKey,
    required String role,
  }) {
    if (!_initialized) return;
    final fm = FirebaseMessaging.instance;

    _fgSub?.cancel();
    _fgSub = FirebaseMessaging.onMessage.listen((msg) {
      final title = msg.notification?.title ?? msg.data['title']?.toString() ?? 'Lingua';
      final body = msg.notification?.body ?? msg.data['body']?.toString() ?? '';
      final target = _resolveRoute(msg.data, role);
      messengerKey.currentState?.showSnackBar(
        SnackBar(
          content: Text(body.isEmpty ? title : '$title\n$body'),
          behavior: SnackBarBehavior.floating,
          action: target != null
              ? SnackBarAction(label: 'Aç', onPressed: () => router.go(target))
              : null,
        ),
      );
    });

    _tapSub?.cancel();
    _tapSub = FirebaseMessaging.onMessageOpenedApp.listen((msg) {
      final target = _resolveRoute(msg.data, role);
      if (target != null) router.go(target);
    });

    fm.getInitialMessage().then((msg) {
      if (msg == null) return;
      final target = _resolveRoute(msg.data, role);
      if (target != null) router.go(target);
    }).catchError((_) {});
  }

  static String? _resolveRoute(Map<String, dynamic> data, String role) {
    final route = (data['route'] ?? '').toString().toLowerCase();
    final type = (data['type'] ?? '').toString().toLowerCase();
    final isChat = route == 'chat' || type.contains('chat');
    final isAttendance = route == 'attendance' || type.contains('attendance');
    final isAppointment = route == 'appointments' || type.contains('appointment');
    final isSchedule =
        route == 'schedule' || type.contains('schedule') || type.contains('makeup');
    final isFinance = route == 'finance' ||
        type.contains('finance') ||
        type.contains('payment') ||
        type.contains('installment');

    return switch (role) {
      'Student' => isChat
          ? '/student/chat'
          : isSchedule
              ? '/student/schedule'
              : null,
      'Parent' => isChat
          ? '/parent/chat'
          : isAttendance
              ? '/parent/attendance'
              : isAppointment
                  ? '/parent/appointments'
                  : isFinance
                      ? '/parent/finance'
                      : isSchedule
                          ? '/parent/schedule'
                          : null,
      'Teacher' => isChat
          ? '/teacher/chat'
          : isAttendance
              ? '/teacher/attendance'
              : isAppointment
                  ? '/teacher/appointments'
                  : isSchedule
                      ? '/teacher/schedule'
                      : null,
      'Director' => isChat
          ? '/director/chat'
          : isAppointment
              ? '/director/appointments'
              : isAttendance || isFinance
                  ? '/director/reports'
                  : isSchedule
                      ? '/director/schedule'
                      : null,
      _ => null,
    };
  }
}
