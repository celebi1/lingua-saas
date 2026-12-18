import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lingua_mobile/core/api_client.dart';
import 'package:lingua_mobile/main.dart';

class _MemoryTokenStorage extends TokenStorage {
  const _MemoryTokenStorage();

  @override
  Future<String?> readAccess() async => null;

  @override
  Future<String?> readRefresh() async => null;
}

void main() {
  testWidgets('App renders login screen when unauthenticated', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          tokenStorageProvider.overrideWithValue(const _MemoryTokenStorage()),
        ],
        child: const LinguaApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Lingua'), findsOneWidget);
    expect(find.text('Giriş Yap'), findsOneWidget);
  });
}
