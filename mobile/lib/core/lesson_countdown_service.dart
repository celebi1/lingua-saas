import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:timezone/data/latest.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import 'models.dart';

/// Shows a persistent Android countdown notification or scheduled iOS alerts
/// for the user's next upcoming weekly lesson slot.
class LessonCountdownService {
  static const _kEnabledKey = 'lesson_countdown_enabled';
  static const _kAndroidCountdownId = 9001;
  static const _kIos15MinId = 9002;
  static const _kIos1MinId = 9003;

  static const _storage = FlutterSecureStorage();
  static final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();

  static bool _initialized = false;
  static bool get isInitialized => _initialized;

  static bool get _isSupportedMobile =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS);

  static Future<void> init() async {
    if (_initialized || !_isSupportedMobile) return;
    try {
      tz_data.initializeTimeZones();
      const androidSettings =
          AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinSettings = DarwinInitializationSettings(
        requestAlertPermission: false,
        requestBadgePermission: false,
        requestSoundPermission: false,
      );
      const settings = InitializationSettings(
        android: androidSettings,
        iOS: darwinSettings,
      );
      await _plugin.initialize(settings);
      _initialized = true;
    } catch (e) {
      debugPrint('LessonCountdownService init skipped: $e');
      _initialized = false;
    }
  }

  static Future<bool> isEnabled() async {
    try {
      final raw = await _storage.read(key: _kEnabledKey);
      return raw == '1';
    } catch (_) {
      return false;
    }
  }

  static Future<void> setEnabled(bool enabled, Dio dio) async {
    try {
      await _storage.write(key: _kEnabledKey, value: enabled ? '1' : '0');
    } catch (e) {
      debugPrint('LessonCountdownService preference write failed: $e');
    }

    if (enabled) {
      if (!_initialized) {
        await init();
      }
      if (!_initialized) return;
      try {
        await _plugin
            .resolvePlatformSpecificImplementation<
                AndroidFlutterLocalNotificationsPlugin>()
            ?.requestNotificationsPermission();
        await _plugin
            .resolvePlatformSpecificImplementation<
                IOSFlutterLocalNotificationsPlugin>()
            ?.requestPermissions(alert: true, badge: true, sound: true);
      } catch (e) {
        debugPrint('LessonCountdownService permission request failed: $e');
      }
      await syncNextLesson(dio);
    } else {
      await cancelAll();
    }
  }

  static Future<void> cancelAll() async {
    if (!_initialized) return;
    try {
      await _plugin.cancel(_kAndroidCountdownId);
      await _plugin.cancel(_kIos15MinId);
      await _plugin.cancel(_kIos1MinId);
    } catch (e) {
      debugPrint('LessonCountdownService cancel failed: $e');
    }
  }

  static Future<void> syncNextLesson(Dio dio) async {
    if (!_isSupportedMobile) return;
    if (!_initialized) {
      await init();
    }
    if (!_initialized) return;

    try {
      final res = await dio.get('/scheduling/slots');
      if (res.data is! List) {
        await cancelAll();
        return;
      }
      final slots = (res.data as List)
          .whereType<Map>()
          .map((e) =>
              ScheduleSlotModel.fromJson(Map<String, dynamic>.from(e)))
          .toList();

      final now = DateTime.now();
      final next = findNextLesson(slots, now: now);
      if (next == null) {
        await cancelAll();
        return;
      }

      final (slot, nextStart) = next;
      final start = _shortTime(slot.startTime);
      final end = _shortTime(slot.endTime);
      final room = slot.roomName?.trim() ?? '';
      final body = room.isNotEmpty ? '$start - $end · $room' : '$start - $end';
      final title = 'Sıradaki Ders: ${slot.className}';

      if (defaultTargetPlatform == TargetPlatform.android) {
        final androidDetails = AndroidNotificationDetails(
          'lesson_countdown',
          'Ders Geri Sayım',
          channelDescription: 'Sıradaki ders için canlı geri sayım bildirimi',
          ongoing: true,
          autoCancel: false,
          usesChronometer: true,
          chronometerCountDown: true,
          showWhen: true,
          when: nextStart.millisecondsSinceEpoch,
          importance: Importance.low,
          priority: Priority.low,
          onlyAlertOnce: true,
        );
        await _plugin.show(
          _kAndroidCountdownId,
          title,
          body,
          NotificationDetails(android: androidDetails),
        );
      } else if (defaultTargetPlatform == TargetPlatform.iOS) {
        await _plugin.cancel(_kIos15MinId);
        await _plugin.cancel(_kIos1MinId);

        const iosDetails = DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
        );
        const details = NotificationDetails(iOS: iosDetails);

        final t15 = nextStart.subtract(const Duration(minutes: 15));
        if (t15.isAfter(now)) {
          await _plugin.zonedSchedule(
            _kIos15MinId,
            title,
            '15 dakika sonra · $body',
            tz.TZDateTime.from(t15, tz.local),
            details,
            androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
          );
        }

        final t1 = nextStart.subtract(const Duration(minutes: 1));
        if (t1.isAfter(now)) {
          await _plugin.zonedSchedule(
            _kIos1MinId,
            title,
            '1 dakika sonra · $body',
            tz.TZDateTime.from(t1, tz.local),
            details,
            androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
          );
        }
      }
    } catch (e) {
      debugPrint('LessonCountdownService sync failed: $e');
    }
  }

  /// Returns the nearest upcoming `(slot, localStartDateTime)` within the next
  /// 7 days strictly after [now], or `null` if [slots] has no valid entries.
  @visibleForTesting
  static (ScheduleSlotModel, DateTime)? findNextLesson(
    List<ScheduleSlotModel> slots, {
    DateTime? now,
  }) {
    final ref = now ?? DateTime.now();
    ScheduleSlotModel? bestSlot;
    DateTime? bestStart;

    for (final slot in slots) {
      final weekday = _parseWeekday(slot.dayOfWeek);
      final hm = _parseHourMinute(slot.startTime);
      if (weekday == null || hm == null) continue;

      final diff = (weekday - ref.weekday + 7) % 7;
      var candidate = DateTime(ref.year, ref.month, ref.day + diff, hm.$1, hm.$2);
      if (!candidate.isAfter(ref)) {
        candidate = candidate.add(const Duration(days: 7));
      }

      if (bestStart == null || candidate.isBefore(bestStart)) {
        bestStart = candidate;
        bestSlot = slot;
      }
    }

    if (bestSlot == null || bestStart == null) return null;
    return (bestSlot, bestStart);
  }

  static int? _parseWeekday(String raw) {
    final lower = raw.trim().toLowerCase();
    return switch (lower) {
      '1' || 'monday' || 'pazartesi' => DateTime.monday,
      '2' || 'tuesday' || 'salı' || 'sali' => DateTime.tuesday,
      '3' || 'wednesday' || 'çarşamba' || 'carsamba' => DateTime.wednesday,
      '4' || 'thursday' || 'perşembe' || 'persembe' => DateTime.thursday,
      '5' || 'friday' || 'cuma' => DateTime.friday,
      '6' || 'saturday' || 'cumartesi' => DateTime.saturday,
      '0' || '7' || 'sunday' || 'pazar' => DateTime.sunday,
      _ => null,
    };
  }

  static (int, int)? _parseHourMinute(String raw) {
    final parts = raw.trim().split(':');
    if (parts.length < 2) return null;
    final h = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    if (h == null || m == null || h < 0 || h > 23 || m < 0 || m > 59) {
      return null;
    }
    return (h, m);
  }

  static String _shortTime(String raw) {
    final t = raw.trim();
    if (t.length >= 5) return t.substring(0, 5);
    return t;
  }
}
