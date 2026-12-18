import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/appointments/appointments_screen.dart';
import '../features/attendance/attendance_screen.dart';
import '../features/attendance/director_reports_screen.dart';
import '../features/auth/force_change_password_screen.dart';
import '../features/auth/login_screen.dart';
import '../features/chat/chat_screen.dart';
import '../features/curriculum/curriculum_screen.dart';
import '../features/exams/exams_screen.dart';
import '../features/finance/parent_finance_screen.dart';
import '../features/games/games_home_screen.dart';
import '../features/games/live_arena_screen.dart';
import '../features/reports/documents_screen.dart';
import '../features/scheduling/schedule_screen.dart';
import '../shells/role_shells.dart';
import 'auth_provider.dart';

String homeForRole(String? role) => switch (role) {
      'Student' => '/student/games',
      'Parent' => '/parent/attendance',
      'Teacher' => '/teacher/attendance',
      'Director' => '/director/chat',
      _ => '/login',
    };

String prefixForRole(String? role) => switch (role) {
      'Student' => '/student',
      'Parent' => '/parent',
      'Teacher' => '/teacher',
      'Director' => '/director',
      _ => '/login',
    };

final routerProvider = Provider<GoRouter>((ref) {
  final notifier = ref.watch(authProvider.notifier);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: notifier.refreshListenable,
    redirect: (context, state) {
      final auth = ref.read(authProvider);
      final loc = state.matchedLocation;

      if (auth.isLoading) {
        return loc == '/splash' ? null : '/splash';
      }

      if (!auth.isAuthenticated) {
        return loc == '/login' ? null : '/login';
      }

      if (auth.user!.mustChangePassword) {
        return loc == '/force-change-password'
            ? null
            : '/force-change-password';
      }

      final role = auth.user?.role;
      final home = homeForRole(role);
      if (home == '/login') return '/login';

      if (loc == '/splash' ||
          loc == '/login' ||
          loc == '/' ||
          loc == '/force-change-password') {
        return home;
      }

      final allowedPrefix = prefixForRole(role);
      if (!loc.startsWith(allowedPrefix)) {
        return home;
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, __) => const _SplashScreen(),
      ),
      GoRoute(
        path: '/login',
        builder: (_, __) => const LoginScreen(),
      ),
      GoRoute(
        path: '/force-change-password',
        builder: (_, __) => const ForceChangePasswordScreen(),
      ),
      // Student shell
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => StudentShell(navigationShell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/student/games',
              builder: (_, __) => const GamesHomeScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/student/curriculum',
              builder: (_, __) => const CurriculumScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/student/exams',
              builder: (_, __) => const ExamsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/student/chat',
              builder: (_, __) => const ChatRoomsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/student/schedule',
              builder: (_, __) => const ScheduleScreen(),
            ),
          ]),
        ],
      ),
      // Parent shell
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => ParentShell(navigationShell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/parent/attendance',
              builder: (_, __) => const AttendanceScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/parent/exams',
              builder: (_, __) => const ExamsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/parent/chat',
              builder: (_, __) => const ChatRoomsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/parent/appointments',
              builder: (_, __) => const AppointmentsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/parent/finance',
              builder: (_, __) => const ParentFinanceScreen(),
            ),
          ]),
        ],
      ),
      // Teacher shell
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => TeacherShell(navigationShell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/teacher/attendance',
              builder: (_, __) => const AttendanceScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/teacher/curriculum',
              builder: (_, __) => const CurriculumScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/teacher/exams',
              builder: (_, __) => const ExamsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/teacher/chat',
              builder: (_, __) => const ChatRoomsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/teacher/appointments',
              builder: (_, __) => const AppointmentsScreen(),
            ),
          ]),
        ],
      ),
      // Director shell
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => DirectorShell(navigationShell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/director/chat',
              builder: (_, __) => const ChatRoomsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/director/reports',
              builder: (_, __) => const DirectorReportsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/director/appointments',
              builder: (_, __) => const AppointmentsScreen(),
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/director/profile',
              builder: (_, __) => const DirectorProfileScreen(),
            ),
          ]),
        ],
      ),
      // Standalone schedule routes (pushed above shells)
      GoRoute(
        path: '/teacher/schedule',
        builder: (_, __) => const ScheduleScreen(),
      ),
      GoRoute(
        path: '/parent/schedule',
        builder: (_, __) => const ScheduleScreen(),
      ),
      GoRoute(
        path: '/director/schedule',
        builder: (_, __) => const ScheduleScreen(),
      ),
      // Standalone documents routes (pushed above shells)
      GoRoute(
        path: '/student/documents',
        builder: (_, __) => const DocumentsScreen(),
      ),
      GoRoute(
        path: '/parent/documents',
        builder: (_, __) => const DocumentsScreen(),
      ),
      // Standalone live arena route (pushed above shells)
      GoRoute(
        path: '/student/arena',
        builder: (_, __) => const LiveArenaScreen(),
      ),
    ],
  );
});

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.translate_rounded, size: 52, color: cs.primary),
            const SizedBox(height: 16),
            const CircularProgressIndicator(),
          ],
        ),
      ),
    );
  }
}
