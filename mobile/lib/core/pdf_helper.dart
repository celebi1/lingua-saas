import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'api_client.dart';

String sanitizePdfFileName(String raw) {
  final cleaned = raw
      .trim()
      .replaceAll(RegExp(r'[^a-zA-Z0-9._-]+'), '_')
      .replaceAll(RegExp(r'_+'), '_');
  final base = cleaned.isEmpty ? 'belge' : cleaned;
  return base.toLowerCase().endsWith('.pdf') ? base : '$base.pdf';
}

Future<void> downloadAndSharePdf({
  required BuildContext context,
  required Dio dio,
  required String path,
  required String fileName,
  String? shareText,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      const SnackBar(
        content: Text('PDF hazırlanıyor...'),
        duration: Duration(seconds: 2),
      ),
    );

  try {
    final res = await dio.get<List<int>>(
      path,
      options: Options(responseType: ResponseType.bytes),
    );
    final bytes = res.data;
    if (bytes == null || bytes.isEmpty) {
      throw Exception('PDF dosyası alınamadı.');
    }

    final dir = await getTemporaryDirectory();
    final safeName = sanitizePdfFileName(fileName);
    final file = File('${dir.path}${Platform.pathSeparator}$safeName');
    await file.writeAsBytes(bytes, flush: true);

    if (context.mounted) {
      messenger.hideCurrentSnackBar();
    }

    final trimmedText = shareText?.trim();
    await SharePlus.instance.share(
      ShareParams(
        files: [
          XFile(file.path, mimeType: 'application/pdf', name: safeName),
        ],
        text: (trimmedText != null && trimmedText.isNotEmpty)
            ? trimmedText
            : null,
      ),
    );
  } catch (e) {
    if (!context.mounted) return;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(extractError(e))));
  }
}
