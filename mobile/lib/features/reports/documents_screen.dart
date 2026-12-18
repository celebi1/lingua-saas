import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../../core/auth_provider.dart';
import '../../core/config.dart';
import '../../core/models.dart';
import '../../core/pdf_helper.dart';
import '../../core/widgets.dart';

class DocumentsScreen extends ConsumerStatefulWidget {
  const DocumentsScreen({super.key});

  @override
  ConsumerState<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends ConsumerState<DocumentsScreen> {
  List<StudentModel> _children = [];
  String? _selectedChildId;
  List<CertificateModel> _certificates = [];
  bool _loading = true;
  String? _error;
  String? _downloadingKey;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final user = ref.read(authProvider).user;
    if (user == null) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final dio = ref.read(dioProvider);
      if (user.isParent) {
        final childRes = await dio.get('/users/my-children');
        _children = (childRes.data as List)
            .map((e) => StudentModel.fromJson(e as Map<String, dynamic>))
            .toList();
        if (_selectedChildId == null ||
            !_children.any((c) => c.id == _selectedChildId)) {
          _selectedChildId = _children.firstOrNull?.id;
        }
      }

      final certRes = await dio.get('/reports/certificates');
      final certs = (certRes.data as List)
          .map((e) => CertificateModel.fromJson(e as Map<String, dynamic>))
          .toList();

      if (!mounted) return;
      setState(() {
        _certificates = certs;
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

  Future<void> _download({
    required String key,
    required String path,
    required String fileName,
    String? shareText,
  }) async {
    if (_downloadingKey != null) return;
    setState(() => _downloadingKey = key);
    try {
      await downloadAndSharePdf(
        context: context,
        dio: ref.read(dioProvider),
        path: path,
        fileName: fileName,
        shareText: shareText,
      );
    } finally {
      if (mounted) setState(() => _downloadingKey = null);
    }
  }

  Future<void> _copyVerifyLink(CertificateModel cert) async {
    final url = certificateVerifyUrl(cert.verificationCode);
    await Clipboard.setData(ClipboardData(text: url));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Doğrulama linki kopyalandı.')),
      );
  }

  StudentModel? get _selectedChild {
    if (_selectedChildId == null) return null;
    for (final c in _children) {
      if (c.id == _selectedChildId) return c;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final cs = Theme.of(context).colorScheme;
    final tt = Theme.of(context).textTheme;

    if (user == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    final visibleCertificates = user.isParent && _selectedChildId != null
        ? _certificates.where((c) => c.studentId == _selectedChildId).toList()
        : _certificates;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Belgeler ve Karne'),
        actions: const [AppBarActions(showDocumentsAction: false)],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    children: [
                      if (user.isStudent || user.isParent) ...[
                        _buildReportCardSection(context, user, cs, tt),
                        const SizedBox(height: 24),
                      ],
                      Row(
                        children: [
                          Icon(
                            Icons.workspace_premium_rounded,
                            size: 20,
                            color: cs.primary,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            user.isStudent
                                ? 'Kur Sertifikalarım'
                                : 'Sertifikalar',
                            style: tt.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(width: 8),
                          if (visibleCertificates.isNotEmpty)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: cs.primaryContainer,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '${visibleCertificates.length}',
                                style: tt.labelSmall?.copyWith(
                                  color: cs.onPrimaryContainer,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      if (visibleCertificates.isEmpty)
                        const EmptyView(
                          icon: Icons.workspace_premium_outlined,
                          title: 'Henüz sertifika bulunmuyor',
                          subtitle:
                              'Tamamlanan kurlar için oluşturulan sertifikalar burada listelenir.',
                        )
                      else
                        ...visibleCertificates.map(
                          (cert) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: _buildCertificateCard(
                              context,
                              cert,
                              showStudentName: !user.isStudent,
                              cs: cs,
                              tt: tt,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
    );
  }

  Widget _buildReportCardSection(
    BuildContext context,
    UserModel user,
    ColorScheme cs,
    TextTheme tt,
  ) {
    final targetId = user.isStudent ? user.id : _selectedChildId;
    final targetName =
        user.isStudent ? user.fullName : (_selectedChild?.fullName ?? '');
    final isBusy = _downloadingKey == 'report-card';

    return Card(
      color: cs.primaryContainer.withOpacity(0.35),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: cs.primary.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    Icons.picture_as_pdf_rounded,
                    color: cs.primary,
                    size: 26,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Gelişim Karnesi (PDF)',
                        style: tt.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Devamsızlık, sınav ve genel ilerleme özetini PDF olarak indirin veya paylaşın.',
                        style: tt.bodySmall
                            ?.copyWith(color: cs.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (user.isParent) ...[
              const SizedBox(height: 14),
              if (_children.isEmpty)
                Text(
                  'Kayıtlı öğrenci bulunamadı.',
                  style: tt.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                )
              else
                DropdownButtonFormField<String>(
                  value: _selectedChildId,
                  decoration: const InputDecoration(
                    labelText: 'Öğrenci',
                    isDense: true,
                    filled: true,
                  ),
                  items: _children
                      .map(
                        (c) => DropdownMenuItem(
                          value: c.id,
                          child: Text(c.fullName),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setState(() => _selectedChildId = v),
                ),
            ],
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: (targetId == null || _downloadingKey != null)
                    ? null
                    : () => _download(
                          key: 'report-card',
                          path: '/reports/students/$targetId/report-card.pdf',
                          fileName: 'gelisim_karnesi_$targetName.pdf',
                          shareText: '$targetName - Gelişim Karnesi',
                        ),
                icon: isBusy
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.download_rounded),
                label: Text(
                  user.isStudent
                      ? 'PDF Karnemi İndir / Paylaş'
                      : 'PDF Karne İndir / Paylaş',
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCertificateCard(
    BuildContext context,
    CertificateModel cert, {
    required bool showStudentName,
    required ColorScheme cs,
    required TextTheme tt,
  }) {
    final dlKey = 'cert-${cert.id}';
    final isBusy = _downloadingKey == dlKey;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: cs.secondaryContainer,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    cert.language.toUpperCase(),
                    style: tt.labelMedium?.copyWith(
                      color: cs.onSecondaryContainer,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${cert.language.toUpperCase()} • ${cert.completedLevel}',
                        style: tt.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      if (showStudentName && cert.studentName.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          cert.studentName,
                          style: tt.bodyMedium,
                        ),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        'Tamamlanma: ${fmtDate(cert.completedAtUtc)}',
                        style: tt.bodySmall
                            ?.copyWith(color: cs.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (cert.note != null && cert.note!.trim().isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                cert.note!.trim(),
                style: tt.bodySmall?.copyWith(color: cs.onSurfaceVariant),
              ),
            ],
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: cs.surfaceContainerHighest.withOpacity(0.6),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.verified_outlined,
                    size: 16,
                    color: cs.onSurfaceVariant,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Doğrulama Kodu: ${cert.verificationCode}',
                      style: tt.bodySmall?.copyWith(
                        fontFamily: 'monospace',
                        color: cs.onSurface,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  onPressed: _downloadingKey != null
                      ? null
                      : () => _download(
                            key: dlKey,
                            path: '/reports/certificates/${cert.id}/download.pdf',
                            fileName:
                                'sertifika_${cert.language}_${cert.completedLevel}_${cert.verificationCode}.pdf',
                            shareText:
                                '${cert.studentName} - ${cert.language} ${cert.completedLevel} Sertifikası',
                          ),
                  icon: isBusy
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.share_rounded, size: 18),
                  label: const Text('PDF İndir / Paylaş'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _copyVerifyLink(cert),
                  icon: const Icon(Icons.link_rounded, size: 18),
                  label: const Text('Doğrulama Linkini Kopyala'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
