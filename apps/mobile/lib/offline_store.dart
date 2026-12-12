import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// Penyimpanan lokal untuk mode offline:
/// - cache konteks event/sesi agar scanner tetap bisa dipakai tanpa jaringan
/// - antrean check-in yang belum tersinkron ke server
class OfflineStore {
  OfflineStore();

  static const _queueKey = 'event_platform_pending_checkins';
  static const _contextPrefix = 'event_platform_operator_context_';

  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();

  String _contextKey(String operatorId) => '$_contextPrefix$operatorId';

  Future<List<OperatorEvent>> loadContext(String operatorId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_contextKey(operatorId));
    if (raw == null || raw.isEmpty) {
      return const [];
    }

    try {
      final payload = jsonDecode(raw);
      if (payload is! Map<String, dynamic>) {
        return const [];
      }
      final events = payload['events'];
      if (events is! List) {
        return const [];
      }
      return events
          .whereType<Map<String, dynamic>>()
          .map(OperatorEvent.fromJson)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> saveContext(
    String operatorId,
    List<OperatorEvent> events,
  ) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _contextKey(operatorId),
      jsonEncode({'events': events.map((event) => event.toJson()).toList()}),
    );
  }

  Future<void> clearContext(String operatorId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_contextKey(operatorId));
  }

  Future<List<PendingCheckin>> loadQueue(String operatorId) async {
    final all = await _readAll();

    return all.where((item) => item.operatorId == operatorId).toList()
      ..sort((a, b) => a.queuedAt.compareTo(b.queuedAt));
  }

  Future<void> enqueue(PendingCheckin item) async {
    final all = await _readAll();
    final filtered = all
        .where(
          (existing) =>
              !(existing.operatorId == item.operatorId &&
                  existing.sessionId == item.sessionId &&
                  existing.qrToken == item.qrToken),
        )
        .toList();

    filtered.add(item);

    // Batasi antrean agar penyimpanan tetap wajar.
    if (filtered.length > 500) {
      filtered.removeRange(0, filtered.length - 500);
    }

    await _writeAll(filtered);
  }

  Future<void> remove(String id) async {
    final all = await _readAll();
    all.removeWhere((item) => item.id == id);
    await _writeAll(all);
  }

  Future<void> clearQueue(String operatorId) async {
    final all = await _readAll();
    all.removeWhere((item) => item.operatorId == operatorId);
    await _writeAll(all);
  }

  Future<List<PendingCheckin>> _readAll() async {
    String? raw;

    try {
      raw = await _secureStorage.read(key: _queueKey);
    } catch (_) {
      return const [];
    }

    if (raw == null || raw.isEmpty) {
      return const [];
    }

    try {
      final payload = jsonDecode(raw);
      if (payload is! List) {
        return const [];
      }
      return payload
          .whereType<Map<String, dynamic>>()
          .map(PendingCheckin.fromJson)
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _writeAll(List<PendingCheckin> items) async {
    try {
      await _secureStorage.write(
        key: _queueKey,
        value: jsonEncode(items.map((item) => item.toJson()).toList()),
      );
    } catch (_) {
      // Jika secure storage gagal, antrean offline tidak tersedia.
    }
  }
}
