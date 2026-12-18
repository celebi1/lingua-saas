import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api_client.dart';
import 'models.dart';
import 'push_service.dart';

enum AuthStatus { loading, authenticated, unauthenticated }

class AuthState {
  final AuthStatus status;
  final UserModel? user;
  final String? notice;

  const AuthState({
    required this.status,
    this.user,
    this.notice,
  });

  const AuthState.loading() : this(status: AuthStatus.loading);
  const AuthState.unauthenticated({String? notice})
      : this(status: AuthStatus.unauthenticated, notice: notice);
  const AuthState.authenticated(UserModel user)
      : this(status: AuthStatus.authenticated, user: user);

  bool get isAuthenticated =>
      status == AuthStatus.authenticated && user != null;
  bool get isLoading => status == AuthStatus.loading;
}

class AuthNotifier extends StateNotifier<AuthState> {
  final Ref _ref;
  final ChangeNotifier refreshListenable = ChangeNotifier();

  AuthNotifier(this._ref) : super(const AuthState.loading()) {
    Future.microtask(() {
      _ref.read(authFailureCallbackProvider.notifier).state = forceLogout;
      restore();
    });
  }

  void _setState(AuthState next) {
    state = next;
    // ignore: invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
    refreshListenable.notifyListeners();
  }

  void updateUser(UserModel user) => _setState(AuthState.authenticated(user));

  Future<void> restore() async {
    final storage = _ref.read(tokenStorageProvider);
    final token = await storage.readAccess();
    if (token == null || token.isEmpty) {
      _setState(const AuthState.unauthenticated());
      return;
    }
    try {
      final res = await _ref.read(dioProvider).get('/auth/me');
      final user = UserModel.fromJson(res.data as Map<String, dynamic>);
      if (user.role == 'SuperAdmin') {
        await storage.clear();
        _setState(const AuthState.unauthenticated(
          notice: 'Süper Admin paneli yalnızca web uygulamasından kullanılabilir.',
        ));
        return;
      }
      _setState(AuthState.authenticated(user));
    } catch (_) {
      await storage.clear();
      _setState(const AuthState.unauthenticated());
    }
  }

  Future<String?> login(String email, String password) async {
    try {
      final res = await _ref.read(dioProvider).post(
        '/auth/login',
        data: {'email': email.trim(), 'password': password},
      );
      final data = res.data as Map<String, dynamic>;
      final user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
      if (user.role == 'SuperAdmin') {
        await _ref.read(tokenStorageProvider).clear();
        const msg =
            'Süper Admin paneli yalnızca web uygulamasından kullanılabilir.';
        _setState(const AuthState.unauthenticated(notice: msg));
        return msg;
      }
      await _ref.read(tokenStorageProvider).save(
            data['accessToken'].toString(),
            data['refreshToken'].toString(),
          );
      _setState(AuthState.authenticated(user));
      return null;
    } catch (e) {
      return extractError(e);
    }
  }

  Future<void> logout() async {
    await PushService.unregisterToken(_ref.read(dioProvider));
    final storage = _ref.read(tokenStorageProvider);
    final refresh = await storage.readRefresh();
    if (refresh != null && refresh.isNotEmpty) {
      try {
        await _ref
            .read(dioProvider)
            .post('/auth/logout', data: {'refreshToken': refresh});
      } catch (_) {
        // Best-effort revoke.
      }
    }
    await storage.clear();
    _setState(const AuthState.unauthenticated());
  }

  void forceLogout() {
    if (state.status == AuthStatus.unauthenticated) return;
    _setState(const AuthState.unauthenticated(
      notice: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.',
    ));
  }

  @override
  void dispose() {
    refreshListenable.dispose();
    super.dispose();
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref);
});
