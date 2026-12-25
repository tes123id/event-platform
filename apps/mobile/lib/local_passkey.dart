import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

class LocalPasskeyRecord {
  const LocalPasskeyRecord({
    required this.email,
    required this.password,
    required this.enabledAt,
  });

  final String email;
  final String password;
  final String enabledAt;

  factory LocalPasskeyRecord.fromJson(Map<String, dynamic> json) {
    return LocalPasskeyRecord(
      email: json['email'] as String,
      password: json['password'] as String,
      enabledAt:
          json['enabledAt'] as String? ?? DateTime.now().toIso8601String(),
    );
  }

  Map<String, dynamic> toJson() => {
    'email': email,
    'password': password,
    'enabledAt': enabledAt,
  };
}

/// PassKey mobile disimpan hanya di secure storage perangkat
/// (Keychain iOS / Keystore Android), tidak pernah dikirim ke server.
class LocalPasskeyStore {
  static const _storageKey = 'event123_local_passkey_v1';
  static const _storage = FlutterSecureStorage();

  static Future<LocalPasskeyRecord?> load() async {
    try {
      final raw = await _storage.read(key: _storageKey);
      if (raw == null || raw.isEmpty) return null;
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return null;
      if (decoded['email'] is! String || decoded['password'] is! String) {
        return null;
      }
      return LocalPasskeyRecord.fromJson(decoded);
    } catch (_) {
      return null;
    }
  }

  static Future<void> save({
    required String email,
    required String password,
    String? enabledAt,
  }) async {
    final record = LocalPasskeyRecord(
      email: email.trim(),
      password: password,
      enabledAt: enabledAt ?? DateTime.now().toIso8601String(),
    );
    await _storage.write(key: _storageKey, value: jsonEncode(record.toJson()));
  }

  static Future<void> updatePassword(String password) async {
    final record = await load();
    if (record == null) return;
    await save(
      email: record.email,
      password: password,
      enabledAt: record.enabledAt,
    );
  }

  static Future<void> syncAfterPasswordLogin({
    required String email,
    required String password,
  }) async {
    final record = await load();
    if (record == null) return;
    if (record.email.toLowerCase() != email.trim().toLowerCase()) return;
    await save(
      email: record.email,
      password: password,
      enabledAt: record.enabledAt,
    );
  }

  static Future<void> clear() async {
    try {
      await _storage.delete(key: _storageKey);
    } catch (_) {
      // Abaikan; status lokal akan dianggap belum aktif.
    }
  }
}

class LocalPasskeyAuthenticator {
  static final LocalAuthentication _auth = LocalAuthentication();

  static Future<bool> authenticate({required String reason}) async {
    try {
      final supported = await _auth.isDeviceSupported();
      if (!supported) return false;
      return await _auth.authenticate(
        localizedReason: reason,
        persistAcrossBackgrounding: true,
      );
    } catch (_) {
      rethrow;
    }
  }
}

String localAuthErrorMessage(Object error, String fallback) {
  if (error is LocalAuthException) {
    switch (error.code) {
      case LocalAuthExceptionCode.userCanceled:
      case LocalAuthExceptionCode.systemCanceled:
      case LocalAuthExceptionCode.timeout:
        return 'Verifikasi PassKey dibatalkan.';
      case LocalAuthExceptionCode.noCredentialsSet:
      case LocalAuthExceptionCode.noBiometricsEnrolled:
        return 'Aktifkan kunci layar atau biometrik di perangkat terlebih dahulu.';
      case LocalAuthExceptionCode.noBiometricHardware:
      case LocalAuthExceptionCode.biometricHardwareTemporarilyUnavailable:
        return 'Biometrik perangkat tidak tersedia saat ini.';
      case LocalAuthExceptionCode.temporaryLockout:
      case LocalAuthExceptionCode.biometricLockout:
        return 'Verifikasi terkunci sementara. Coba lagi beberapa saat.';
      default:
        return fallback;
    }
  }
  return fallback;
}
