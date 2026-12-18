import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/widgets.dart';

String _installmentStatusLabel(String status) => switch (status) {
      'Pending' => 'Bekliyor',
      'Paid' => 'Ödendi',
      'Overdue' => 'Gecikti',
      'Partial' => 'Kısmi',
      _ => status,
    };

Color _installmentStatusColor(String status, ColorScheme cs) => switch (status) {
      'Pending' => Colors.blueGrey,
      'Paid' => Colors.green,
      'Overdue' => cs.error,
      'Partial' => Colors.orange,
      _ => cs.outline,
    };

class ParentFinanceScreen extends ConsumerStatefulWidget {
  const ParentFinanceScreen({super.key});

  @override
  ConsumerState<ParentFinanceScreen> createState() =>
      _ParentFinanceScreenState();
}

class _ParentFinanceScreenState extends ConsumerState<ParentFinanceScreen> {
  List<StudentModel> _children = [];
  String? _selectedChildId;
  List<ContractModel> _contracts = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadInitial();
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
      await _loadContracts();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = extractError(e);
        _loading = false;
      });
    }
  }

  Future<void> _loadContracts() async {
    if (_selectedChildId == null) {
      if (!mounted) return;
      setState(() {
        _contracts = [];
        _loading = false;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res =
          await ref.read(dioProvider).get('/finance/students/$_selectedChildId');
      final list = (res.data as List)
          .map((e) => ContractModel.fromJson(e as Map<String, dynamic>))
          .toList();
      if (!mounted) return;
      setState(() {
        _contracts = list;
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
        title: const BrandTitle(title: 'Ödemeler'),
        actions: const [AppBarActions()],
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
                  _loadContracts();
                },
              ),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorView(message: _error!, onRetry: _loadInitial)
                    : _children.isEmpty
                        ? const EmptyView(
                            icon: Icons.family_restroom_outlined,
                            title: 'Kayıtlı öğrenci bulunamadı',
                          )
                        : _buildBody(cs),
          ),
        ],
      ),
    );
  }

  Widget _buildBody(ColorScheme cs) {
    if (_contracts.isEmpty) {
      return RefreshIndicator(
        onRefresh: _loadContracts,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: const [
            SizedBox(height: 80),
            EmptyView(
              icon: Icons.receipt_long_outlined,
              title: 'Sözleşme bulunamadı',
              subtitle: 'Bu öğrenci için kayıtlı ödeme planı yok.',
            ),
          ],
        ),
      );
    }

    final totalNet = _contracts.fold<double>(0, (s, c) => s + c.netAmount);
    final totalPaid = _contracts.fold<double>(0, (s, c) => s + c.paidTotal);
    final totalRemaining =
        _contracts.fold<double>(0, (s, c) => s + c.remainingTotal);

    return RefreshIndicator(
      onRefresh: _loadContracts,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: _SummaryBox(
                  label: 'Toplam Net',
                  value: fmtCurrency(totalNet),
                  color: cs.primary,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _SummaryBox(
                  label: 'Ödenen',
                  value: fmtCurrency(totalPaid),
                  color: Colors.green,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _SummaryBox(
                  label: 'Kalan',
                  value: fmtCurrency(totalRemaining),
                  color: totalRemaining > 0 ? Colors.orange : cs.outline,
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            'Sözleşmeler ve Taksitler',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          ..._contracts.map((contract) => Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _ContractCard(contract: contract),
              )),
        ],
      ),
    );
  }
}

class _SummaryBox extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _SummaryBox({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: TextStyle(color: cs.onSurfaceVariant, fontSize: 11),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(
                value,
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 14,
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

class _ContractCard extends StatelessWidget {
  final ContractModel contract;

  const _ContractCard({required this.contract});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final title = contract.courseLabel.trim().isNotEmpty
        ? contract.courseLabel
        : (contract.className ?? 'Sözleşme');

    return Card(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        shape: const Border(),
        collapsedShape: const Border(),
        tilePadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
        title: Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          [
            if (contract.className != null &&
                contract.className!.trim().isNotEmpty)
              contract.className!,
            '${contract.installmentCount} taksit',
          ].join(' • '),
          style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
        ),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(
              fmtCurrency(contract.netAmount),
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
            ),
            Text(
              'Kalan: ${fmtCurrency(contract.remainingTotal)}',
              style: TextStyle(
                fontSize: 11,
                color: contract.remainingTotal > 0
                    ? Colors.orange.shade700
                    : Colors.green,
              ),
            ),
          ],
        ),
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: cs.surfaceContainerLow,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Wrap(
              spacing: 16,
              runSpacing: 6,
              children: [
                _DetailPair('Brüt', fmtCurrency(contract.totalAmount)),
                if (contract.discountAmount > 0)
                  _DetailPair('İndirim', '-${fmtCurrency(contract.discountAmount)}'),
                if (contract.downPayment > 0)
                  _DetailPair('Peşinat', fmtCurrency(contract.downPayment)),
                _DetailPair('Net', fmtCurrency(contract.netAmount)),
                _DetailPair('Ödenen', fmtCurrency(contract.paidTotal)),
                _DetailPair('Kalan', fmtCurrency(contract.remainingTotal)),
              ],
            ),
          ),
          if (contract.note != null && contract.note!.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: Text(
                contract.note!,
                style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
              ),
            ),
          ],
          const SizedBox(height: 10),
          if (contract.installments.isEmpty)
            Text(
              'Taksit planı bulunmuyor.',
              style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13),
            )
          else
            ...contract.installments.map((inst) {
              final statusColor = _installmentStatusColor(inst.status, cs);
              return Column(
                children: [
                  const Divider(height: 1),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Taksit #${inst.installmentNo}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'Vade: ${fmtDate(inst.dueDateUtc)}',
                                style: TextStyle(
                                  color: cs.onSurfaceVariant,
                                  fontSize: 12,
                                ),
                              ),
                              if (inst.paidAmount > 0)
                                Text(
                                  'Ödenen: ${fmtCurrency(inst.paidAmount)}',
                                  style: const TextStyle(
                                    color: Colors.green,
                                    fontSize: 12,
                                  ),
                                ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              fmtCurrency(inst.amount),
                              style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: statusColor.withOpacity(0.14),
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: Text(
                                _installmentStatusLabel(inst.status),
                                style: TextStyle(
                                  color: statusColor,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 11,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              );
            }),
        ],
      ),
    );
  }
}

class _DetailPair extends StatelessWidget {
  final String label;
  final String value;

  const _DetailPair(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text('$label: ',
            style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12)),
        Text(value,
            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12)),
      ],
    );
  }
}
