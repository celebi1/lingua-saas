import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

class AppointmentsScreen extends ConsumerWidget {
  const AppointmentsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authProvider).user;
    if (user?.isParent == true) {
      return const _ParentAppointmentsView();
    }
    return const _StaffAppointmentsView();
  }
}

class _ParentAppointmentsView extends ConsumerStatefulWidget {
  const _ParentAppointmentsView();

  @override
  ConsumerState<_ParentAppointmentsView> createState() =>
      _ParentAppointmentsViewState();
}

class _ParentAppointmentsViewState
    extends ConsumerState<_ParentAppointmentsView>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  List<StudentModel> _children = [];
  String? _selectedChildId;
  List<AppointmentOwnerModel> _owners = [];
  String? _selectedOwnerId;
  List<SlotModel> _slots = [];
  List<AppointmentModel> _appointments = [];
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
      final dio = ref.read(dioProvider);
      final results = await Future.wait([
        dio.get('/users/my-children'),
        dio.get('/appointments/owners'),
        dio.get('/appointments'),
      ]);
      _children = (results[0].data as List)
          .map((e) => StudentModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _owners = (results[1].data as List)
          .map((e) => AppointmentOwnerModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _appointments = (results[2].data as List)
          .map((e) => AppointmentModel.fromJson(e as Map<String, dynamic>))
          .toList();
      _selectedChildId ??= _children.firstOrNull?.id;
      _selectedOwnerId ??= _owners.firstOrNull?.id;
      await _loadSlots();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadSlots() async {
    if (_selectedOwnerId == null) {
      setState(() {
        _slots = [];
        _loading = false;
      });
      return;
    }
    try {
      final res = await ref
          .read(dioProvider)
          .get('/appointments/owners/$_selectedOwnerId/availability');
      if (!mounted) return;
      setState(() {
        _slots = (res.data as List)
            .map((e) => SlotModel.fromJson(e as Map<String, dynamic>))
            .where((s) => !s.isBooked)
            .toList();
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

  Future<void> _book(SlotModel slot) async {
    if (_selectedChildId == null) return;
    final noteCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Randevu Talep Et'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${fmtDate(slot.startsAtUtc)}  ${fmtTime(slot.startsAtUtc)} - ${fmtTime(slot.endsAtUtc)}',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: noteCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Not (isteğe bağlı)',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Vazgeç'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Talep Et'),
          ),
        ],
      ),
    );
    if (ok != true) return;

    try {
      await ref.read(dioProvider).post(
        '/appointments',
        data: {
          'slotId': slot.id,
          'studentId': _selectedChildId,
          if (noteCtrl.text.trim().isNotEmpty) 'note': noteCtrl.text.trim(),
        },
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Randevu talebi gönderildi.')),
      );
      _loadInitial();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _cancel(String id) async {
    try {
      await ref.read(dioProvider).post('/appointments/$id/cancel');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Randevu iptal edildi.')),
      );
      _loadInitial();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Randevu'),
        actions: const [AppBarActions()],
        bottom: TabBar(
          controller: _tabs,
          tabs: const [
            Tab(text: 'Randevu Al'),
            Tab(text: 'Randevularım'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _loadInitial)
              : TabBarView(
                  controller: _tabs,
                  children: [
                    _buildBookTab(),
                    _buildMyAppointmentsTab(),
                  ],
                ),
    );
  }

  String _formatOwnerLabel(AppointmentOwnerModel o) {
    final roleText = roleLabel(o.role);
    final trimmed = o.fullName.trim();
    final lower = trimmed.toLowerCase();
    final hasRole = lower.contains('(${roleText.toLowerCase()})') ||
        (o.role == 'Director' && lower.contains('(müdür)'));
    final base = hasRole ? trimmed : '$trimmed ($roleText)';
    return o.availableSlotCount > 0
        ? '$base — ${o.availableSlotCount} müsait slot'
        : '$base — müsait slot yok';
  }

  Widget _buildBookTab() {
    final grouped = <String, List<SlotModel>>{};
    for (final s in _slots) {
      final key = fmtDate(s.startsAtUtc);
      grouped.putIfAbsent(key, () => []).add(s);
    }

    return RefreshIndicator(
      onRefresh: _loadInitial,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_children.isNotEmpty) ...[
            DropdownButtonFormField<String>(
              value: _selectedChildId,
              decoration:
                  const InputDecoration(labelText: 'Öğrenci', isDense: true),
              items: _children
                  .map((c) =>
                      DropdownMenuItem(value: c.id, child: Text(c.fullName)))
                  .toList(),
              onChanged: (v) => setState(() => _selectedChildId = v),
            ),
            const SizedBox(height: 12),
          ],
          if (_owners.isNotEmpty) ...[
            DropdownButtonFormField<String>(
              value: _selectedOwnerId,
              isExpanded: true,
              decoration: const InputDecoration(
                  labelText: 'Öğretmen / Müdür', isDense: true),
              items: _owners
                  .map((o) => DropdownMenuItem(
                        value: o.id,
                        child: Text(
                          _formatOwnerLabel(o),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ))
                  .toList(),
              onChanged: (v) {
                setState(() => _selectedOwnerId = v);
                _loadSlots();
              },
            ),
            const SizedBox(height: 16),
          ],
          Text('Müsait Saatler',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          if (grouped.isEmpty)
            const EmptyView(
              icon: Icons.event_busy_outlined,
              title: 'Seçili kişi için müsait slot yok',
            )
          else
            ...grouped.entries.map((entry) {
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${entry.key} · ${entry.value.length} açık slot',
                        style: Theme.of(context).textTheme.labelLarge?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: entry.value.map((s) {
                          return ActionChip(
                            avatar: const Icon(Icons.schedule_rounded, size: 16),
                            label: Text(
                              '${fmtTime(s.startsAtUtc)}–${fmtTime(s.endsAtUtc)}',
                            ),
                            onPressed: () => _book(s),
                          );
                        }).toList(),
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildMyAppointmentsTab() {
    if (_appointments.isEmpty) {
      return const EmptyView(
        icon: Icons.calendar_month_outlined,
        title: 'Henüz randevunuz yok',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadInitial,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _appointments.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, i) {
          final a = _appointments[i];
          final canCancel =
              a.status == 'Requested' || a.status == 'Approved';
          return Card(
            child: ListTile(
              title: Text(
                a.ownerName,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${a.studentName} • ${fmtDate(a.startsAtUtc)} ${fmtTime(a.startsAtUtc)}'),
                  if (a.responseNote != null && a.responseNote!.isNotEmpty)
                    Text('Yanıt: ${a.responseNote}'),
                ],
              ),
              trailing: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Chip(
                    label: Text(appointmentStatusLabel(a.status),
                        style: const TextStyle(fontSize: 11)),
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              onTap: canCancel
                  ? () async {
                      final ok = await showDialog<bool>(
                        context: context,
                        builder: (ctx) => AlertDialog(
                          title: const Text('Randevuyu İptal Et'),
                          content: const Text(
                              'Bu randevuyu iptal etmek istiyor musunuz?'),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(ctx, false),
                              child: const Text('Vazgeç'),
                            ),
                            FilledButton(
                              onPressed: () => Navigator.pop(ctx, true),
                              child: const Text('İptal Et'),
                            ),
                          ],
                        ),
                      );
                      if (ok == true) _cancel(a.id);
                    }
                  : null,
            ),
          );
        },
      ),
    );
  }
}

class _StaffAppointmentsView extends ConsumerStatefulWidget {
  const _StaffAppointmentsView();

  @override
  ConsumerState<_StaffAppointmentsView> createState() =>
      _StaffAppointmentsViewState();
}

class _StaffAppointmentsViewState
    extends ConsumerState<_StaffAppointmentsView> {
  List<AppointmentModel> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioProvider).get('/appointments');
      if (!mounted) return;
      setState(() {
        _items = (res.data as List)
            .map((e) => AppointmentModel.fromJson(e as Map<String, dynamic>))
            .toList();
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

  Future<void> _action(String id, String verb, {String? note}) async {
    try {
      await ref.read(dioProvider).post(
        '/appointments/$id/$verb',
        data: verb == 'reject' ? {'note': note} : null,
      );
      if (!mounted) return;
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(extractError(e))));
    }
  }

  Future<void> _reject(String id) async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Randevuyu Reddet'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(labelText: 'Neden (isteğe bağlı)'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Vazgeç'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Reddet'),
          ),
        ],
      ),
    );
    if (ok == true) {
      _action(id, 'reject', note: ctrl.text.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Randevular'),
        actions: const [AppBarActions()],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : _items.isEmpty
                  ? const EmptyView(
                      icon: Icons.calendar_month_outlined,
                      title: 'Randevu talebi yok',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: _items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (_, i) {
                          final a = _items[i];
                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${a.parentName} (${a.studentName})',
                                          style: const TextStyle(
                                              fontWeight: FontWeight.w600),
                                        ),
                                      ),
                                      Chip(
                                        label: Text(
                                            appointmentStatusLabel(a.status),
                                            style:
                                                const TextStyle(fontSize: 11)),
                                        visualDensity: VisualDensity.compact,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${fmtDate(a.startsAtUtc)}  ${fmtTime(a.startsAtUtc)} - ${fmtTime(a.endsAtUtc)}',
                                    style:
                                        TextStyle(color: cs.onSurfaceVariant),
                                  ),
                                  if (a.note != null && a.note!.isNotEmpty) ...[
                                    const SizedBox(height: 4),
                                    Text('Not: ${a.note}'),
                                  ],
                                  if (a.status == 'Requested') ...[
                                    const SizedBox(height: 10),
                                    Row(
                                      children: [
                                        FilledButton.tonal(
                                          onPressed: () =>
                                              _action(a.id, 'approve'),
                                          child: const Text('Onayla'),
                                        ),
                                        const SizedBox(width: 8),
                                        OutlinedButton(
                                          onPressed: () => _reject(a.id),
                                          child: const Text('Reddet'),
                                        ),
                                      ],
                                    ),
                                  ] else if (a.status == 'Approved') ...[
                                    const SizedBox(height: 8),
                                    TextButton(
                                      onPressed: () => _action(a.id, 'cancel'),
                                      child: const Text('İptal Et'),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
