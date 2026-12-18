import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

const _dayOrder = <String>[
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

String _normalizeDay(String raw) {
  final lower = raw.trim().toLowerCase();
  return switch (lower) {
    '1' || 'monday' || 'pazartesi' => 'Monday',
    '2' || 'tuesday' || 'salı' || 'sali' => 'Tuesday',
    '3' || 'wednesday' || 'çarşamba' || 'carsamba' => 'Wednesday',
    '4' || 'thursday' || 'perşembe' || 'persembe' => 'Thursday',
    '5' || 'friday' || 'cuma' => 'Friday',
    '6' || 'saturday' || 'cumartesi' => 'Saturday',
    '0' || '7' || 'sunday' || 'pazar' => 'Sunday',
    _ => raw,
  };
}

String _dayLabel(String day) => switch (_normalizeDay(day)) {
      'Monday' => 'Pazartesi',
      'Tuesday' => 'Salı',
      'Wednesday' => 'Çarşamba',
      'Thursday' => 'Perşembe',
      'Friday' => 'Cuma',
      'Saturday' => 'Cumartesi',
      'Sunday' => 'Pazar',
      _ => day,
    };

String _shortTime(String raw) {
  final t = raw.trim();
  if (t.length >= 5) return t.substring(0, 5);
  return t;
}

String _makeupStatusLabel(String status) => switch (status) {
      'Scheduled' => 'Planlandı',
      'Completed' => 'Tamamlandı',
      'Cancelled' => 'İptal',
      _ => status,
    };

Color _makeupStatusColor(String status, ColorScheme cs) => switch (status) {
      'Scheduled' => cs.primary,
      'Completed' => Colors.green,
      'Cancelled' => cs.error,
      _ => cs.outline,
    };

class ScheduleScreen extends ConsumerStatefulWidget {
  const ScheduleScreen({super.key});

  @override
  ConsumerState<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends ConsumerState<ScheduleScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<ScheduleSlotModel> _slots = [];
  List<MakeupLessonModel> _makeups = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      final results = await Future.wait([
        dio.get('/scheduling/slots'),
        dio.get('/scheduling/makeups'),
      ]);
      if (!mounted) return;
      final slots = (results[0].data as List)
          .map((e) => ScheduleSlotModel.fromJson(e as Map<String, dynamic>))
          .toList()
        ..sort((a, b) => a.startTime.compareTo(b.startTime));
      final makeups = (results[1].data as List)
          .map((e) => MakeupLessonModel.fromJson(e as Map<String, dynamic>))
          .toList()
        ..sort((a, b) {
          final ad = a.scheduledAtUtc;
          final bd = b.scheduledAtUtc;
          if (ad == null && bd == null) return 0;
          if (ad == null) return 1;
          if (bd == null) return -1;
          return ad.compareTo(bd);
        });
      setState(() {
        _slots = slots;
        _makeups = makeups;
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

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final user = ref.watch(authProvider).user;

    return Scaffold(
      appBar: AppBar(
        title: const BrandTitle(title: 'Program'),
        actions: const [AppBarActions(showScheduleAction: false)],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Haftalık Program'),
            Tab(text: 'Telafi Dersleri'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : TabBarView(
                  controller: _tabs,
                  children: [
                    _buildWeeklyTab(cs, user),
                    _buildMakeupsTab(cs, user),
                  ],
                ),
    );
  }

  Widget _buildWeeklyTab(ColorScheme cs, UserModel? user) {
    if (_slots.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: const [
            SizedBox(height: 80),
            EmptyView(
              icon: Icons.calendar_view_week_outlined,
              title: 'Haftalık ders programı boş',
              subtitle: 'Planlanmış ders saati bulunmuyor.',
            ),
          ],
        ),
      );
    }

    final grouped = <String, List<ScheduleSlotModel>>{};
    for (final slot in _slots) {
      final key = _normalizeDay(slot.dayOfWeek);
      grouped.putIfAbsent(key, () => []).add(slot);
    }

    final orderedKeys = [
      ..._dayOrder.where(grouped.containsKey),
      ...grouped.keys.where((k) => !_dayOrder.contains(k)),
    ];

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: orderedKeys.length,
        itemBuilder: (context, index) {
          final dayKey = orderedKeys[index];
          final daySlots = grouped[dayKey]!;
          return Padding(
            padding: const EdgeInsets.only(bottom: 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 4,
                      height: 18,
                      decoration: BoxDecoration(
                        color: cs.primary,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      _dayLabel(dayKey),
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '(${daySlots.length} ders)',
                      style: Theme.of(context)
                          .textTheme
                          .bodySmall
                          ?.copyWith(color: cs.onSurfaceVariant),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ...daySlots.map((slot) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 8),
                                decoration: BoxDecoration(
                                  color: cs.primaryContainer.withOpacity(0.7),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      _shortTime(slot.startTime),
                                      style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: cs.onPrimaryContainer,
                                        fontSize: 13,
                                      ),
                                    ),
                                    Text(
                                      _shortTime(slot.endTime),
                                      style: TextStyle(
                                        color: cs.onPrimaryContainer
                                            .withOpacity(0.8),
                                        fontSize: 12,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      slot.className.isNotEmpty
                                          ? slot.className
                                          : 'Ders',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w600,
                                        fontSize: 15,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Wrap(
                                      spacing: 12,
                                      runSpacing: 4,
                                      children: [
                                        if (slot.roomName != null &&
                                            slot.roomName!.trim().isNotEmpty)
                                          _MetaItem(
                                            icon: Icons.meeting_room_outlined,
                                            text: slot.roomName!,
                                          ),
                                        if (slot.teacherName.trim().isNotEmpty)
                                          _MetaItem(
                                            icon: Icons.person_outline_rounded,
                                            text: slot.teacherName,
                                          ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    )),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildMakeupsTab(ColorScheme cs, UserModel? user) {
    if (_makeups.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: const [
            SizedBox(height: 80),
            EmptyView(
              icon: Icons.event_available_outlined,
              title: 'Telafi dersi bulunmuyor',
              subtitle: 'Planlanmış veya tamamlanmış telafi dersiniz yok.',
            ),
          ],
        ),
      );
    }

    final isStaff = user?.isStaff ?? false;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _makeups.length,
        itemBuilder: (context, index) {
          final m = _makeups[index];
          final statusColor = _makeupStatusColor(m.status, cs);
          return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (m.topic != null && m.topic!.trim().isNotEmpty)
                                    ? m.topic!
                                    : (m.className != null &&
                                            m.className!.trim().isNotEmpty)
                                        ? '${m.className} - Telafi'
                                        : 'Telafi Dersi',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 15,
                                ),
                              ),
                              if (m.className != null &&
                                  m.className!.trim().isNotEmpty) ...[
                                const SizedBox(height: 2),
                                Text(
                                  m.className!,
                                  style: TextStyle(
                                    color: cs.onSurfaceVariant,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: statusColor.withOpacity(0.14),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            _makeupStatusLabel(m.status),
                            style: TextStyle(
                              color: statusColor,
                              fontWeight: FontWeight.w600,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 14,
                      runSpacing: 6,
                      children: [
                        _MetaItem(
                          icon: Icons.schedule_rounded,
                          text: fmtDate(m.scheduledAtUtc, includeTime: true),
                        ),
                        if (m.durationMinutes > 0)
                          _MetaItem(
                            icon: Icons.timer_outlined,
                            text: '${m.durationMinutes} dk',
                          ),
                        if (m.roomName != null &&
                            m.roomName!.trim().isNotEmpty)
                          _MetaItem(
                            icon: Icons.meeting_room_outlined,
                            text: m.roomName!,
                          ),
                        if (isStaff && m.studentName.trim().isNotEmpty)
                          _MetaItem(
                            icon: Icons.school_outlined,
                            text: m.studentName,
                          ),
                        if (!isStaff && m.teacherName.trim().isNotEmpty)
                          _MetaItem(
                            icon: Icons.person_outline_rounded,
                            text: m.teacherName,
                          ),
                      ],
                    ),
                    if (m.note != null && m.note!.trim().isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        m.note!,
                        style: TextStyle(
                          color: cs.onSurfaceVariant,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _MetaItem extends StatelessWidget {
  final IconData icon;
  final String text;

  const _MetaItem({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.onSurfaceVariant;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: color),
        const SizedBox(width: 4),
        Text(text, style: TextStyle(color: color, fontSize: 13)),
      ],
    );
  }
}
