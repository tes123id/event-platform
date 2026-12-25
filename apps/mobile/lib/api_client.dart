import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:passkeys/authenticator.dart';
import 'package:passkeys/types.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

class ApiException implements Exception {
  const ApiException({
    required this.status,
    required this.code,
    required this.message,
    this.details,
  });

  final int status;
  final String code;
  final String message;
  final dynamic details;

  bool get isNetworkError => status == 0 || code == 'NETWORK_ERROR';

  @override
  String toString() => message;
}

class ApiClient {
  ApiClient();

  static const _baseUrlKey = 'event_platform_api_base_url';
  static const _cookieKey = 'event_platform_session_cookie';
  static const _userKey = 'event_platform_cached_user';
  static const _requestTimeout = Duration(seconds: 15);
  static const _defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:3000/api/v1',
  );

  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  String baseUrl = _defaultBaseUrl;
  String? _cookie;

  bool get hasSession => _cookie != null && _cookie!.isNotEmpty;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    baseUrl = prefs.getString(_baseUrlKey) ?? _defaultBaseUrl;

    try {
      _cookie = await _storage.read(key: _cookieKey);
    } catch (_) {
      _cookie = null;
    }
  }

  Future<void> saveBaseUrl(String value) async {
    final normalized = value.trim().replaceFirst(RegExp(r'/+$'), '');
    if (normalized.isEmpty) {
      return;
    }
    baseUrl = normalized;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_baseUrlKey, normalized);
  }

  Future<http.Response> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final uri = Uri.parse('$baseUrl$path');
    final headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    };

    if (_cookie != null && _cookie!.isNotEmpty) {
      headers['Cookie'] = _cookie!;
    }

    switch (method) {
      case 'GET':
        return _guardNetwork(http.get(uri, headers: headers));
      case 'POST':
        return _guardNetwork(
          http.post(uri, headers: headers, body: jsonEncode(body ?? {})),
        );
      case 'PATCH':
        return _guardNetwork(
          http.patch(uri, headers: headers, body: jsonEncode(body ?? {})),
        );
      case 'DELETE':
        return _guardNetwork(http.delete(uri, headers: headers));
      default:
        throw const ApiException(
          status: 0,
          code: 'INVALID_METHOD',
          message: 'HTTP method tidak valid.',
        );
    }
  }

  Future<http.Response> _guardNetwork(Future<http.Response> request) async {
    try {
      return await request.timeout(_requestTimeout);
    } on TimeoutException {
      throw const ApiException(
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Koneksi ke server terlalu lama. Periksa jaringan Anda.',
      );
    } on SocketException {
      throw const ApiException(
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat terhubung ke server. Periksa jaringan Anda.',
      );
    } on http.ClientException {
      throw const ApiException(
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat terhubung ke server. Periksa jaringan Anda.',
      );
    } on IOException {
      throw const ApiException(
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat terhubung ke server. Periksa jaringan Anda.',
      );
    }
  }

  Map<String, dynamic> _decode(http.Response response) {
    Map<String, dynamic> payload;

    try {
      payload = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      throw ApiException(
        status: response.statusCode,
        code: 'INVALID_RESPONSE',
        message: 'Respons server tidak valid.',
      );
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      final error = payload['error'];
      final errorMap = error is Map<String, dynamic> ? error : null;
      throw ApiException(
        status: response.statusCode,
        code: errorMap?['code'] as String? ?? 'API_ERROR',
        message:
            errorMap?['message'] as String? ?? 'Terjadi kesalahan pada server.',
        details: errorMap?['details'],
      );
    }

    return payload;
  }

  void _captureCookie(http.Response response) {
    final raw = response.headers['set-cookie'];
    if (raw == null) {
      return;
    }

    final match = RegExp(r'emp_session=([^;]+)').firstMatch(raw);
    if (match != null) {
      _cookie = 'emp_session=${match.group(1)}';
    }
  }

  Future<void> _persistCookie() async {
    if (_cookie == null) {
      await _storage.delete(key: _cookieKey);
      return;
    }
    await _storage.write(key: _cookieKey, value: _cookie);
  }

  Future<AuthUser> login({
    required String email,
    required String password,
  }) async {
    final response = await _send(
      'POST',
      '/auth/login',
      body: {'email': email.trim(), 'password': password},
    );
    _captureCookie(response);
    final payload = _decode(response);
    final user = AuthUser.fromJson(
      (payload['data'] as Map<String, dynamic>)['user'] as Map<String, dynamic>,
    );
    await _persistCookie();
    await saveCachedUser(user);
    return user;
  }

  Future<AuthUser> loginWithPasskey({String? email}) async {
    final optionsResponse = await _send(
      'POST',
      '/auth/passkeys/login/options',
      body: {
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
      },
    );
    final optionsPayload = _decode(optionsResponse);
    final optionsData = optionsPayload['data'] as Map<String, dynamic>;
    final challengeId = optionsData['challengeId'] as String;

    final authenticator = PasskeyAuthenticator();
    final credential = await authenticator.authenticate(
      AuthenticateRequestType.fromJsonString(
        jsonEncode(optionsData['options']),
      ),
    );

    final verifyResponse = await _send(
      'POST',
      '/auth/passkeys/login/verify',
      body: {
        'challengeId': challengeId,
        'response': jsonDecode(credential.toJsonString()),
      },
    );
    _captureCookie(verifyResponse);
    final verifyPayload = _decode(verifyResponse);
    final user = AuthUser.fromJson(
      (verifyPayload['data'] as Map<String, dynamic>)['user']
          as Map<String, dynamic>,
    );
    await _persistCookie();
    await saveCachedUser(user);
    return user;
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    final response = await _send(
      'POST',
      '/auth/change-password',
      body: {'currentPassword': currentPassword, 'newPassword': newPassword},
    );
    _decode(response);
  }

  Future<List<PasskeyInfo>> fetchPasskeys() async {
    final response = await _send('GET', '/auth/passkeys');
    final payload = _decode(response);
    final data = payload['data'] as Map<String, dynamic>;
    final items = data['items'] as List<dynamic>? ?? [];
    return items
        .map((item) => PasskeyInfo.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<PasskeyInfo> registerPasskey({String? name}) async {
    final optionsResponse = await _send(
      'POST',
      '/auth/passkeys/register/options',
      body: const {},
    );
    final optionsPayload = _decode(optionsResponse);
    final optionsData = optionsPayload['data'] as Map<String, dynamic>;
    final challengeId = optionsData['challengeId'] as String;

    final authenticator = PasskeyAuthenticator();
    final credential = await authenticator.register(
      RegisterRequestType.fromJsonString(jsonEncode(optionsData['options'])),
    );

    final verifyResponse = await _send(
      'POST',
      '/auth/passkeys/register/verify',
      body: {
        'challengeId': challengeId,
        if (name != null && name.trim().isNotEmpty) 'name': name.trim(),
        'response': jsonDecode(credential.toJsonString()),
      },
    );
    final verifyPayload = _decode(verifyResponse);
    final data = verifyPayload['data'] as Map<String, dynamic>;
    return PasskeyInfo.fromJson(data['passkey'] as Map<String, dynamic>);
  }

  Future<void> deletePasskey(String passkeyId) async {
    final response = await _send('DELETE', '/auth/passkeys/$passkeyId');
    _decode(response);
  }

  Future<AuthUser?> me() async {
    if (!hasSession) {
      return null;
    }

    final response = await _send('GET', '/auth/me');
    if (response.statusCode == 401) {
      await clearSession();
      return null;
    }

    final payload = _decode(response);
    final user = (payload['data'] as Map<String, dynamic>)['user'];
    if (user == null) {
      return null;
    }
    final authUser = AuthUser.fromJson(user as Map<String, dynamic>);
    await saveCachedUser(authUser);
    return authUser;
  }

  Future<AuthUser?> loadCachedUser() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_userKey);
    if (raw == null || raw.isEmpty) {
      return null;
    }

    try {
      return AuthUser.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveCachedUser(AuthUser user) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_userKey, jsonEncode(user.toJson()));
  }

  Future<void> clearCachedUser() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_userKey);
  }

  Future<void> logout() async {
    try {
      if (hasSession) {
        await _send('POST', '/auth/logout');
      }
    } catch (_) {
      // Session tetap dibersihkan secara lokal.
    }
    await clearSession();
  }

  Future<void> clearSession() async {
    _cookie = null;
    await _persistCookie();
    await clearCachedUser();
  }

  Future<List<OperatorEvent>> fetchOperatorContext() async {
    final response = await _send('GET', '/attendance/context');
    final payload = _decode(response);
    final data = payload['data'] as Map<String, dynamic>;
    final events = data['events'] as List<dynamic>? ?? [];
    return events
        .map((item) => OperatorEvent.fromJson(item as Map<String, dynamic>))
        .toList();
  }

  Future<AttendancePreview> previewAttendance({
    required String sessionId,
    required String qrToken,
  }) async {
    final response = await _send(
      'POST',
      '/attendance/preview',
      body: {'sessionId': sessionId, 'qrToken': qrToken},
    );
    final payload = _decode(response);
    return AttendancePreview.fromJson(payload['data'] as Map<String, dynamic>);
  }

  Future<AttendanceResult> verifyAttendance({
    required String sessionId,
    required String qrToken,
  }) async {
    final response = await _send(
      'POST',
      '/attendance/verify',
      body: {'sessionId': sessionId, 'qrToken': qrToken},
    );
    final payload = _decode(response);
    return AttendanceResult.fromJson(payload['data'] as Map<String, dynamic>);
  }

  Future<List<AttendanceRow>> fetchSessionAttendances({
    required String eventId,
    required String sessionId,
  }) async {
    final response = await _send(
      'GET',
      '/events/$eventId/sessions/$sessionId/attendances',
    );
    final payload = _decode(response);
    final data = payload['data'] as Map<String, dynamic>;
    final items = data['items'] as List<dynamic>? ?? [];
    return items
        .map((item) => AttendanceRow.fromJson(item as Map<String, dynamic>))
        .toList();
  }
}
