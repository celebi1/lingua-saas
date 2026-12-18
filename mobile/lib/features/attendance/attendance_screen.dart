import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

class AttendanceScreen extends ConsumerWidget {
  const AttendanceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authProvider).user;
    if (user?.isParent == true) {
      return const _ParentAttendanceView();
    }
    return const _TeacherAttendanceView();
  }
}

class _TeacherAttendanceView extends ConsumerStatefulWidget {
  const _TeacherAttendanceView();

  @override
  ConsumerState<_TeacherAttendanceView> createState() =>
      _TeacherAttendanceViewState();
}

class _TeacherAttendanceViewState
    extends ConsumerState<_TeacherAttendanceView> {
  List<ClassModel> _classes = [];
  String? _selectedClassId;
  List<StudentModel> _students = [];
  final Map<String, String> _statuses = {};
  List<AttendanceSessionModel> _sessions = [];
  bool _loading = true;
  bool _saving = false;
  String? _error;

  static const _options = ['Present', 'Absent', 'Late', 'Excused'];

  @override
  void initState() {
    super.initState();
    _loadClasses();
  }

  Future<void> _loadClasses() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioProvider).get('/classes');
      _classes = (res.data as List)
          .map((e) => ClassModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _selectedClassId ??= _classes.firstOrNull?.id;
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
      final dio = ref.read(dioProvider);
      final results = await Future.wait([
        dio.get('/classes/$_selectedClassId/students'),
        dio.get('/classes/$_selectedClassId/attendance'),
      ]);
      final students = (results[0].data as List)
          .map((e) => StudentModel.fromJson(e as Map<String, dynamic>))
          .toList();
      final sessions = (results[1].data as List)
          .map((e) => AttendanceSessionModel.fromJson(e as Map<String, dynamic>))
          .toList();
      if (!mounted) return;
      setState(() {
        _students = students;
        _statuses
          ..clear()
          ..addEntries(students.map((s) => MapEntry(s.id, 'Present')));
        _sessions = sessions;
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

  Future<void> _save() async {
    if (_selectedClassId == null || _students.isEmpty) return;
    setState(() => _saving = true);
    try {
      final records = _students
          .map((s) => {
                'studentId': s.id,
                'status': _statuses[s.id] ?? 'Present',
              })
          .toList();
      await ref.read(dioProvider).post(
        '/classes/$_selectedClassId/attendance',
        data: {'records': records},
      );
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Yoklama kaydedildi.')),
      );
      _loadClassData();
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Yoklama'),
        actions: const [AppBarActions()],
      ),
      body: Column(
        children: [
          if (_classes.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<String>(
                value: _selectedClassId,
                decoration:
                    const InputDecoration(labelText: 'Sınıf', isDense: true),
                items: _classes
                    .map((c) =>
                        DropdownMenuItem(value: c.id, child: Text(c.name)))
                    .toList(),
                onChanged: (v) {
                  setState(() => _selectedClassId = v);
                  _loadClassData();
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadClasses)
                    : _students.isEmpty
                        ? const EmptyView(
                            icon: Icons.people_outline,
                            title: 'Bu sınıfta kayıtlı öğrenci yok',
                          )
                        : RefreshIndicator(
                            onRefresh: _loadClassData,
                            child: ListView(
                              padding: const EdgeInsets.all(16),
                              children: [
                                ..._students.map((st) {
                                  final cur = _statuses[st.id] ?? 'Present';
                                  return Padding(
                                    padding: const EdgeInsets.only(bottom: 10),
                                    child: Card(
                                      child: Padding(
                                        padding: const EdgeInsets.all(12),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              st.fullName,
                                              style: const TextStyle(
                                                  fontWeight: FontWeight.w600),
                                            ),
                                            const SizedBox(height: 8),
                                            SegmentedButton<String>(
                                              showSelectedIcon: false,
                                              segments: _options
                                                  .map((o) => ButtonSegment(
                                                        value: o,
                                                        label: Text(
                                                          attendanceLabel(o),
                                                          style: const TextStyle(
                                                              fontSize: 12),
                                                        ),
                                                      ))
                                                  .toList(),
                                              selected: {cur},
                                              onSelectionChanged: (set) {
                                                setState(() {
                                                  _statuses[st.id] = set.first;
                                                });
                                              },
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  );
                                }),
                                const SizedBox(height: 8),
                                FilledButton.icon(
                                  onPressed: _saving ? null : _save,
                                  icon: _saving
                                      ? const SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                              strokeWidth: 2),
                                        )
                                      : const Icon(Icons.save_rounded),
                                  label: const Text('Yoklamayı Kaydet'),
                                ),
                                if (_sessions.isNotEmpty) ...[
                                  const SizedBox(height: 24),
                                  Text(
                                    'Son Yoklamalar',
                                    style:
                                        Theme.of(context).textTheme.titleMedium,
                                  ),
                                  const SizedBox(height: 8),
                                  ..._sessions.take(10).map((s) {
                                    return Padding(
                                      padding: const EdgeInsets.only(bottom: 8),
                                      child: Card(
                                        child: ListTile(
                                          title: Text(fmtDate(s.lessonAtUtc,
                                              includeTime: true)),
                                          subtitle: Text(
                                            'Var: ${s.present} • Yok: ${s.absent} • Geç: ${s.late} • İzinli: ${s.excused}',
                                            style: TextStyle(
                                                color: cs.onSurfaceVariant),
                                          ),
                                        ),
                                      ),
                                    );
                                  }),
                                ],
                              ],
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class _ParentAttendanceView extends ConsumerStatefulWidget {
  const _ParentAttendanceView();

  @override
  ConsumerState<_ParentAttendanceView> createState() =>
      _ParentAttendanceViewState();
}

class _ParentAttendanceViewState extends ConsumerState<_ParentAttendanceView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<StudentModel> _children = [];
  String? _selectedChildId;
  StudentAttendanceModel? _attendance;
  List<NotificationModel> _notifications = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _loadInitial();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadInitial() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioProvider).get('/users/my-children');
      _children = (res.data as List)
          .map((e) => StudentModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _selectedChildId ??= _children.firstOrNull?.id;
      await _loadData();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioProvider);
      StudentAttendanceModel? att;
      if (_selectedChildId != null) {
        final aRes = await dio.get('/attendance/students/$_selectedChildId');
        att = StudentAttendanceModel.fromJson(aRes.data as Map<String, dynamic>);
      }
      final nRes = await dio.get('/notifications/mine');
      final notifs = (nRes.data as List)
          .map((e) => NotificationModel.fromJson(e as Map<String, dynamic>))
          .toList();
      if (!mounted) return;
      setState(() {
        _attendance = att;
        _notifications = notifs;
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

  Future<void> _markRead(NotificationModel n) async {
    if (n.isRead) return;
    try {
      await ref.read(dioProvider).post('/notifications/${n.id}/read');
      _loadData();
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final unread = _notifications.where((n) => !n.isRead).length;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Takip'),
        actions: const [AppBarActions()],
        bottom: TabBar(
          controller: _tabs,
          tabs: [
            const Tab(text: 'Yoklama'),
            Tab(text: unread > 0 ? 'Bildirimler ($unread)' : 'Bildirimler'),
          ],
        ),
      ),
      body: Column(
        children: [
          if (_children.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: DropdownButtonFormField<String>(
                value: _selectedChildId,
                decoration:
                    const InputDecoration(labelText: 'Öğrenci', isDense: true),
                items: _children
                    .map((c) =>
                        DropdownMenuItem(value: c.id, child: Text(c.fullName)))
                    .toList(),
                onChanged: (v) {
                  setState(() => _selectedChildId = v);
                  _loadData();
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadInitial)
                    : TabBarView(
                        controller: _tabs,
                        children: [
                          _buildAttendanceTab(cs),
                          _buildNotificationsTab(cs),
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildAttendanceTab(ColorScheme cs) {
    final a = _attendance;
    if (a == null) {
      return const EmptyView(
        icon: Icons.fact_check_outlined,
        title: 'Yoklama kaydı bulunamadı',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: cs.primaryContainer.withOpacity(0.5),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  Text(
                    '%${a.attendancePercent.toStringAsFixed(1)}',
                    style: Theme.of(context)
                        .textTheme
                        .displaySmall
                        ?.copyWith(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  Text('Devam Oranı (${a.total} ders)'),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Chip(label: Text('Var: ${a.present}')),
                      Chip(label: Text('Yok: ${a.absent}')),
                      Chip(label: Text('Geç: ${a.late}')),
                      Chip(label: Text('İzinli: ${a.excused}')),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          ...a.items.map((item) {
            final color = attendanceColor(item.status, cs);
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: ListTile(
                  title: Text(item.className),
                  subtitle: Text(fmtDate(item.lessonAtUtc, includeTime: true)),
                  trailing: Chip(
                    label: Text(
                      attendanceLabel(item.status),
                      style: TextStyle(color: color),
                    ),
                    backgroundColor: color.withOpacity(0.12),
                    visualDensity: VisualDensity.compact,
                  ),
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildNotificationsTab(ColorScheme cs) {
    if (_notifications.isEmpty) {
      return const EmptyView(
        icon: Icons.notifications_none_rounded,
        title: 'Henüz bildirim yok',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _notifications.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, i) {
          final n = _notifications[i];
          return Card(
            color: n.isRead ? null : cs.primaryContainer.withOpacity(0.3),
            child: ListTile(
              leading: Icon(
                n.isRead
                    ? Icons.notifications_outlined
                    : Icons.notifications_active_rounded,
                color: n.isRead ? cs.outline : cs.primary,
              ),
              title: Text(
                n.title,
                style: TextStyle(
                  fontWeight: n.isRead ? FontWeight.normal : FontWeight.bold,
                ),
              ),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(n.body),
                  const SizedBox(height: 4),
                  Text(
                    fmtDate(n.createdAtUtc, includeTime: true),
                    style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
                  ),
                ],
              ),
              onTap: () => _markRead(n),
            ),
          );
        },
      ),
    );
  }
}
