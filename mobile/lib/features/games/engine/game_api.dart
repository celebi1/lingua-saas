import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api_client.dart';
import '../../../core/models.dart';

class GameApi {
  final Dio _dio;
  GameApi(this._dio);

  Future<List<GameAssignmentModel>> assignments(String classId) async {
    final res = await _dio.get('/classes/$classId/game-assignments');
    return (res.data as List)
        .map((e) => GameAssignmentModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<LeaderboardModel> leaderboard(String classId, {int weeksAgo = 0}) async {
    final res = await _dio.get(
      '/classes/$classId/games/leaderboard',
      queryParameters: {'weeksAgo': weeksAgo},
    );
    return LeaderboardModel.fromJson(res.data as Map<String, dynamic>);
  }

  Future<GameSessionModel> startSession({
    required String mode,
    required String language,
    required String level,
    required int unitNo,
    String? classId,
    String? assignmentId,
    int count = 10,
  }) async {
    final res = await _dio.post(
      '/games/sessions',
      data: {
        'mode': mode,
        'language': language,
        'level': level,
        'unitNo': unitNo,
        if (classId != null) 'classId': classId,
        if (assignmentId != null) 'assignmentId': assignmentId,
        'count': count,
      },
    );
    return GameSessionModel.fromJson(res.data as Map<String, dynamic>);
  }

  Future<SessionResultModel> completeSession(
    String sessionId,
    List<Map<String, dynamic>> answers,
  ) async {
    final res = await _dio.post(
      '/games/sessions/$sessionId/complete',
      data: {'answers': answers},
    );
    return SessionResultModel.fromJson(res.data as Map<String, dynamic>);
  }
}

final gameApiProvider = Provider<GameApi>((ref) {
  return GameApi(ref.watch(dioProvider));
});
