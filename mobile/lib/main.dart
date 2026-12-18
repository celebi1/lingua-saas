import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/api_client.dart';
import 'core/auth_provider.dart';
import 'core/lesson_countdown_service.dart';
import 'core/models.dart';
import 'core/push_service.dart';
import 'core/router.dart';
import 'core/theme.dart';

final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await PushService.initFirebase();
  await LessonCountdownService.init();
  runApp(const ProviderScope(child: LinguaApp()));
}

class LinguaApp extends ConsumerWidget {
  const LinguaApp({super.key});

  Future<void> _fetchBranding(WidgetRef ref, String userId) async {
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get('/tenants/current/branding');
      if (res.data is Map<String, dynamic> &&
          ref.read(authProvider).user?.id == userId) {
        ref.read(brandingProvider.notifier).state =
            BrandingModel.fromJson(res.data as Map<String, dynamic>);
      }
    } catch (_) {
      // Fall back to default branding silently.
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    final themeMode = ref.watch(themeModeProvider);
    final branding = ref.watch(brandingProvider);
    final seedColor = parseHexColor(branding?.primaryColorHex);
    final appLightTheme = buildTheme(Brightness.light, seedColor);
    final appDarkTheme = buildTheme(Brightness.dark, seedColor);

    ref.listen<AuthState>(authProvider, (prev, next) {
      if (next.isAuthenticated && prev?.user?.id != next.user?.id) {
        final dio = ref.read(dioProvider);
        PushService.registerToken(dio);
        PushService.bindListeners(
          router: router,
          messengerKey: rootMessengerKey,
          role: next.user!.role,
        );
        _fetchBranding(ref, next.user!.id);
        final user = next.user!;
        if (user.isStudent || user.isTeacher) {
          LessonCountdownService.isEnabled().then((enabled) {
            if (enabled) {
              LessonCountdownService.syncNextLesson(dio);
            }
          });
        }
      } else if (!next.isAuthenticated && (prev?.isAuthenticated ?? false)) {
        ref.read(brandingProvider.notifier).state = null;
        LessonCountdownService.cancelAll();
      }
    });

    final appTitle =
        branding != null && branding.name.trim().isNotEmpty ? branding.name : 'Lingua';

    return MaterialApp.router(
      title: appTitle,
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: rootMessengerKey,
      theme: appLightTheme,
      darkTheme: appDarkTheme,
      themeMode: themeMode,
      routerConfig: router,
    );
  }
}
