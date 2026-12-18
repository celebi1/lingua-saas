import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

class DirectorReportsScreen extends ConsumerStatefulWidget {
  const DirectorReportsScreen({super.key});

  @override
  ConsumerState<DirectorReportsScreen> createState() =>
      _DirectorReportsScreenState();
}

class _DirectorReportsScreenState extends ConsumerState<DirectorReportsScreen> {
  CashFlowSummaryModel? _finance;
  List<ClassAttendanceSummaryModel> _attendance = [];
  List<ClassExamReportModel> _exams = [];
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
      final dio = ref.read(dioProvider);
      final results = await Future.wait([
        dio.get('/attendance/summary'),
        dio.get('/exams/report'),
        dio.get('/finance/summary'),
      ]);
      if (!mounted) return;
      setState(() {
        _attendance = (results[0].data as List)
            .map((e) =>
                ClassAttendanceSummaryModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _exams = (results[1].data as List)
            .map((e) =>
                ClassExamReportModel.fromJson(e as Map<String, dynamic>))
            .toList();
        _finance = results[2].data is Map<String, dynamic>
            ? CashFlowSummaryModel.fromJson(
                results[2].data as Map<String, dynamic>)
            : null;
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

    return Scaffold(
      appBar: AppBar(
        title: const BrandTitle(title: 'Raporlar'),
        actions: const [AppBarActions()],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (_finance != null) ...[
                        Text(
                          'Finans Özeti',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: _FinanceMetricCard(
                                label: 'Bu Ay Tahsil Edilen',
                                value:
                                    fmtCurrency(_finance!.collectedThisMonth),
                                icon: Icons.trending_up_rounded,
                                color: Colors.green,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: _FinanceMetricCard(
                                label: 'Bekleyen Toplam',
                                value: fmtCurrency(_finance!.pendingTotal),
                                icon: Icons.hourglass_bottom_rounded,
                                color: cs.primary,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: _FinanceMetricCard(
                                label: 'Geciken Toplam',
                                value: fmtCurrency(_finance!.overdueTotal),
                                icon: Icons.warning_amber_rounded,
                                color: _finance!.overdueTotal > 0
                                    ? cs.error
                                    : cs.outline,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: _FinanceMetricCard(
                                label: 'Geciken Taksit',
                                value: '${_finance!.overdueInstallmentCount}',
                                icon: Icons.event_busy_rounded,
                                color: _finance!.overdueInstallmentCount > 0
                                    ? Colors.orange
                                    : cs.outline,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 20),
                      ],
                      Text(
                        'Sınıf Yoklama Özeti',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_attendance.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('Yoklama verisi bulunamadı.'),
                          ),
                        )
                      else
                        ..._attendance.map((a) {
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            a.className,
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w600),
                                          ),
                                        ),
                                        Text(
                                          '%${a.attendancePercent.toStringAsFixed(1)}',
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            color: cs.primary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(6),
                                      child: LinearProgressIndicator(
                                        value: (a.attendancePercent / 100)
                                            .clamp(0.0, 1.0),
                                        minHeight: 7,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      '${a.sessions} ders • Var: ${a.present} • Yok: ${a.absent} • Geç: ${a.late} • İzinli: ${a.excused}',
                                      style: TextStyle(
                                          color: cs.onSurfaceVariant,
                                          fontSize: 12),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                      const SizedBox(height: 20),
                      Text(
                        'Sınıf Sınav Raporu',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_exams.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('Sınav verisi bulunamadı.'),
                          ),
                        )
                      else
                        ..._exams.map((ex) {
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Card(
                              child: ListTile(
                                title: Text(
                                  ex.className,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w600),
                                ),
                                subtitle: Text(
                                  '${ex.examCount} sınav (${ex.publishedCount} yayında) • ${ex.attemptCount} katılım',
                                ),
                                trailing: Chip(
                                  label: Text(
                                      'Ort. %${ex.averagePercent.toStringAsFixed(1)}'),
                                  visualDensity: VisualDensity.compact,
                                ),
                              ),
                            ),
                          );
                        }),
                    ],
                  ),
                ),
    );
  }
}

class _FinanceMetricCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  const _FinanceMetricCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 18, color: color),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    label,
                    style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                value,
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 18,
                  color: color,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
