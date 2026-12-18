import 'package:intl/intl.dart';

const String apiBaseUrl = String.fromEnvironment(
  'API_URL',
  defaultValue: 'http://10.0.2.2:5048',
);

const String apiPrefix = '/api/v1';

const String webBaseUrl = String.fromEnvironment(
  'WEB_URL',
  defaultValue: 'http://localhost:5173',
);

String certificateVerifyUrl(String code) {
  final base = webBaseUrl.endsWith('/')
      ? webBaseUrl.substring(0, webBaseUrl.length - 1)
      : webBaseUrl;
  return '$base/verify/${Uri.encodeComponent(code.trim())}';
}

String? mediaUrl(String? path) {
  if (path == null) return null;
  final trimmed = path.trim();
  if (trimmed.isEmpty) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  final base = apiBaseUrl.endsWith('/')
      ? apiBaseUrl.substring(0, apiBaseUrl.length - 1)
      : apiBaseUrl;
  final rel = trimmed.startsWith('/') ? trimmed : '/$trimmed';
  return '$base$rel';
}

final _dateFmt = DateFormat('dd.MM.yyyy');
final _dateTimeFmt = DateFormat('dd.MM.yyyy HH:mm');
final _timeFmt = DateFormat('HH:mm');
final _currencyFmt = NumberFormat('#,##0.00', 'tr_TR');

String fmtCurrency(double amount) => '₺${_currencyFmt.format(amount)}';

String fmtDate(DateTime? dt, {bool includeTime = false}) {
  if (dt == null) return '-';
  final local = dt.toLocal();
  return includeTime ? _dateTimeFmt.format(local) : _dateFmt.format(local);
}

String fmtTime(DateTime? dt) {
  if (dt == null) return '-';
  return _timeFmt.format(dt.toLocal());
}
