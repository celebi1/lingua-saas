import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/auth_provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../core/widgets.dart';

class _ShellScaffold extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  final List<NavigationDestination> destinations;

  const _ShellScaffold({
    required this.navigationShell,
    required this.destinations,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        onDestinationSelected: (index) {
          navigationShell.goBranch(
            index,
            initialLocation: index == navigationShell.currentIndex,
          );
        },
        destinations: destinations,
      ),
    );
  }
}

class StudentShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const StudentShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) => _ShellScaffold(
        navigationShell: navigationShell,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.sports_esports_outlined),
            selectedIcon: Icon(Icons.sports_esports_rounded),
            label: 'Oyunlar',
          ),
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book_rounded),
            label: 'Dersler',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment_rounded),
            label: 'Sınavlar',
          ),
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline_rounded),
            selectedIcon: Icon(Icons.chat_bubble_rounded),
            label: 'Sohbet',
          ),
          NavigationDestination(
            icon: Icon(Icons.calendar_view_week_outlined),
            selectedIcon: Icon(Icons.calendar_view_week_rounded),
            label: 'Program',
          ),
        ],
      );
}

class ParentShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const ParentShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) => _ShellScaffold(
        navigationShell: navigationShell,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.fact_check_outlined),
            selectedIcon: Icon(Icons.fact_check_rounded),
            label: 'Takip',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment_rounded),
            label: 'Sınavlar',
          ),
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline_rounded),
            selectedIcon: Icon(Icons.chat_bubble_rounded),
            label: 'Sohbet',
          ),
          NavigationDestination(
            icon: Icon(Icons.calendar_month_outlined),
            selectedIcon: Icon(Icons.calendar_month_rounded),
            label: 'Randevu',
          ),
          NavigationDestination(
            icon: Icon(Icons.payments_outlined),
            selectedIcon: Icon(Icons.payments_rounded),
            label: 'Ödeme',
          ),
        ],
      );
}

class TeacherShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const TeacherShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) => _ShellScaffold(
        navigationShell: navigationShell,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.how_to_reg_outlined),
            selectedIcon: Icon(Icons.how_to_reg_rounded),
            label: 'Yoklama',
          ),
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book_rounded),
            label: 'Dersler',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment_rounded),
            label: 'Sınavlar',
          ),
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline_rounded),
            selectedIcon: Icon(Icons.chat_bubble_rounded),
            label: 'Sohbet',
          ),
          NavigationDestination(
            icon: Icon(Icons.calendar_month_outlined),
            selectedIcon: Icon(Icons.calendar_month_rounded),
            label: 'Randevu',
          ),
        ],
      );
}

class DirectorShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;
  const DirectorShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) => _ShellScaffold(
        navigationShell: navigationShell,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline_rounded),
            selectedIcon: Icon(Icons.chat_bubble_rounded),
            label: 'Sohbet',
          ),
          NavigationDestination(
            icon: Icon(Icons.analytics_outlined),
            selectedIcon: Icon(Icons.analytics_rounded),
            label: 'Raporlar',
          ),
          NavigationDestination(
            icon: Icon(Icons.calendar_month_outlined),
            selectedIcon: Icon(Icons.calendar_month_rounded),
            label: 'Randevu',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings_rounded),
            label: 'Profil',
          ),
        ],
      );
}

class DirectorProfileScreen extends ConsumerWidget {
  const DirectorProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authProvider).user;
    final branding = ref.watch(brandingProvider);
    final mode = ref.watch(themeModeProvider);
    final isDark = mode == ThemeMode.dark;
    final cs = Theme.of(context).colorScheme;
    final resolvedLogo = mediaUrl(branding?.logoUrl);

    return Scaffold(
      appBar: AppBar(
        title: const BrandTitle(title: 'Profil & Ayarlar'),
        actions: const [AppBarActions()],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 28,
                    backgroundColor: cs.primaryContainer,
                    child: Icon(Icons.person_rounded,
                        size: 30, color: cs.onPrimaryContainer),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          user?.fullName ?? '-',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          user?.email ?? '-',
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: cs.onSurfaceVariant),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          children: [
                            Chip(
                              label: Text(roleLabel(user?.role ?? '')),
                              visualDensity: VisualDensity.compact,
                            ),
                            if (user?.tenantName != null)
                              Chip(
                                label: Text(user!.tenantName!),
                                visualDensity: VisualDensity.compact,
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
          const SizedBox(height: 16),
          if (branding != null) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        if (resolvedLogo != null)
                          ClipRRect(
                            borderRadius: BorderRadius.circular(10),
                            child: CachedNetworkImage(
                              imageUrl: resolvedLogo,
                              width: 44,
                              height: 44,
                              fit: BoxFit.cover,
                              placeholder: (_, __) => Container(
                                width: 44,
                                height: 44,
                                color: cs.primaryContainer,
                                child: Icon(Icons.school_rounded,
                                    color: cs.onPrimaryContainer),
                              ),
                              errorWidget: (_, __, ___) => CircleAvatar(
                                radius: 22,
                                backgroundColor: cs.primaryContainer,
                                child: Icon(Icons.school_rounded,
                                    color: cs.onPrimaryContainer),
                              ),
                            ),
                          )
                        else
                          CircleAvatar(
                            radius: 22,
                            backgroundColor: cs.primaryContainer,
                            child: Icon(Icons.school_rounded,
                                color: cs.onPrimaryContainer),
                          ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                branding.name.isNotEmpty
                                    ? branding.name
                                    : (user?.tenantName ?? 'Kurum'),
                                style: Theme.of(context)
                                    .textTheme
                                    .titleMedium
                                    ?.copyWith(fontWeight: FontWeight.w600),
                              ),
                              if (branding.planName != null &&
                                  branding.planName!.trim().isNotEmpty)
                                Text(
                                  'Paket: ${branding.planName}',
                                  style: Theme.of(context)
                                      .textTheme
                                      .bodySmall
                                      ?.copyWith(color: cs.onSurfaceVariant),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    const Divider(height: 1),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 16,
                      runSpacing: 8,
                      children: [
                        if (branding.maxStudents > 0)
                          _QuotaItem(
                            icon: Icons.groups_outlined,
                            label: 'Öğrenci Kotası',
                            value: '${branding.maxStudents}',
                          ),
                        if (branding.maxTeachers > 0)
                          _QuotaItem(
                            icon: Icons.badge_outlined,
                            label: 'Öğretmen Kotası',
                            value: '${branding.maxTeachers}',
                          ),
                        if (branding.monthlySmsQuota > 0)
                          _QuotaItem(
                            icon: Icons.sms_outlined,
                            label: 'Aylık SMS',
                            value:
                                '${branding.usedSmsThisMonth} / ${branding.monthlySmsQuota}',
                          ),
                        if (branding.subscriptionEndsAtUtc != null)
                          _QuotaItem(
                            icon: Icons.event_outlined,
                            label: 'Abonelik Bitiş',
                            value: fmtDate(branding.subscriptionEndsAtUtc),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          Card(
            child: Column(
              children: [
                SwitchListTile(
                  secondary: Icon(
                    isDark
                        ? Icons.dark_mode_rounded
                        : Icons.light_mode_rounded,
                  ),
                  title: const Text('Koyu Tema'),
                  subtitle: const Text('Uygulama görünümünü değiştirin'),
                  value: isDark,
                  onChanged: (v) {
                    ref.read(themeModeProvider.notifier).state =
                        v ? ThemeMode.dark : ThemeMode.light;
                  },
                ),
                const Divider(height: 1),
                const ListTile(
                  leading: Icon(Icons.dns_outlined),
                  title: Text('API Sunucusu'),
                  subtitle: Text(apiBaseUrl),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          FilledButton.tonalIcon(
            onPressed: () => ref.read(authProvider.notifier).logout(),
            icon: Icon(Icons.logout_rounded, color: cs.error),
            label: Text('Çıkış Yap', style: TextStyle(color: cs.error)),
          ),
        ],
      ),
    );
  }
}

class _QuotaItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _QuotaItem({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 16, color: cs.primary),
        const SizedBox(width: 6),
        Text(
          '$label: ',
          style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
        ),
        Text(
          value,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12),
        ),
      ],
    );
  }
}
