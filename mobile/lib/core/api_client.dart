import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'config.dart';

const _kAccessTokenKey = 'lingua_access_token';
const _kRefreshTokenKey = 'lingua_refresh_token';

class TokenStorage {
  final FlutterSecureStorage _storage;

  const TokenStorage([this._storage = const FlutterSecureStorage()]);

  Future<String?> readAccess() => _storage.read(key: _kAccessTokenKey);
  Future<String?> readRefresh() => _storage.read(key: _kRefreshTokenKey);

  Future<void> save(String accessToken, String refreshToken) async {
    await _storage.write(key: _kAccessTokenKey, value: accessToken);
    await _storage.write(key: _kRefreshTokenKey, value: refreshToken);
  }

  Future<void> clear() async {
    await _storage.delete(key: _kAccessTokenKey);
    await _storage.delete(key: _kRefreshTokenKey);
  }
}

class ApiClient {
  final Dio dio;
  final TokenStorage storage;
  final void Function()? onAuthFailure;

  Completer<String?>? _refreshCompleter;

  ApiClient({
    required this.storage,
    this.onAuthFailure,
  }) : dio = Dio(
          BaseOptions(
            baseUrl: '$apiBaseUrl$apiPrefix',
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(seconds: 25),
            headers: {'Content-Type': 'application/json'},
          ),
        ) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final isAuthEndpoint = options.path.startsWith('/auth/login') ||
              options.path.startsWith('/auth/refresh') ||
              options.path.startsWith('/auth/forgot-password') ||
              options.path.startsWith('/auth/reset-password');
          if (!isAuthEndpoint) {
            final token = await storage.readAccess();
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (err, handler) async {
          final status = err.response?.statusCode;
          final req = err.requestOptions;
          final isAuthEndpoint = req.path.startsWith('/auth/login') ||
              req.path.startsWith('/auth/refresh') ||
              req.path.startsWith('/auth/logout') ||
              req.path.startsWith('/auth/forgot-password') ||
              req.path.startsWith('/auth/reset-password');
          final alreadyRetried = req.extra['_retried'] == true;

          if (status == 401 && !isAuthEndpoint && !alreadyRetried) {
            final newToken = await _refreshToken();
            if (newToken != null) {
              req.extra['_retried'] = true;
              req.headers['Authorization'] = 'Bearer $newToken';
              try {
                final response = await dio.fetch(req);
                return handler.resolve(response);
              } on DioException catch (e) {
                return handler.next(e);
              }
            }
            await storage.clear();
            onAuthFailure?.call();
          }
          handler.next(err);
        },
      ),
    );
  }

  Future<String?> _refreshToken() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }
    final completer = Completer<String?>();
    _refreshCompleter = completer;

    try {
      final refresh = await storage.readRefresh();
      if (refresh == null || refresh.isEmpty) {
        completer.complete(null);
        return null;
      }
      final res = await Dio(
        BaseOptions(
          baseUrl: '$apiBaseUrl$apiPrefix',
          headers: {'Content-Type': 'application/json'},
        ),
      ).post('/auth/refresh', data: {'refreshToken': refresh});

      final data = res.data as Map<String, dynamic>;
      final access = data['accessToken']?.toString();
      final nextRefresh = data['refreshToken']?.toString();
      if (access != null && nextRefresh != null) {
        await storage.save(access, nextRefresh);
        completer.complete(access);
        return access;
      }
      completer.complete(null);
      return null;
    } catch (_) {
      completer.complete(null);
      return null;
    } finally {
      _refreshCompleter = null;
    }
  }
}

final tokenStorageProvider = Provider<TokenStorage>((ref) {
  return const TokenStorage();
});

final authFailureCallbackProvider = StateProvider<void Function()?>((ref) {
  return null;
});

final apiClientProvider = Provider<ApiClient>((ref) {
  final storage = ref.watch(tokenStorageProvider);
  return ApiClient(
    storage: storage,
    onAuthFailure: () {
      ref.read(authFailureCallbackProvider)?.call();
    },
  );
});

final dioProvider = Provider<Dio>((ref) => ref.watch(apiClientProvider).dio);

String extractError(Object e) {
  if (e is DioException) {
    final data = e.response?.data;
    if (data is Map) {
      final detail = data['detail'] ?? data['message'] ?? data['error'];
      if (detail != null && detail.toString().trim().isNotEmpty) {
        return detail.toString();
      }
      final errors = data['errors'];
      if (errors is Map && errors.isNotEmpty) {
        final first = errors.values.first;
        if (first is List && first.isNotEmpty) {
          return first.first.toString();
        }
      }
      final title = data['title'];
      if (title != null && title.toString().trim().isNotEmpty) {
        return title.toString();
      }
    }
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return 'Sunucuya bağlanılamadı. İnternet bağlantınızı veya API adresini kontrol edin.';
    }
    if (e.response?.statusCode == 403) {
      return 'Bu işlem için yetkiniz yok.';
    }
    if (e.response?.statusCode == 404) {
      return 'İstenen kayıt bulunamadı.';
    }
    return e.message ?? 'Bir ağ hatası oluştu.';
  }
  return e.toString().replaceFirst('Exception: ', '');
}
