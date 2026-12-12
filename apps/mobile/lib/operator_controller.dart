import 'dart:async';
import 'dart:math';

import 'package:flutter/widgets.dart';

import 'api_client.dart';
import 'models.dart';
import 'offline_store.dart';

/// State bersama untuk halaman beranda, riwayat, dan scanner.
///
/// Controller ini menyimpan konteks event/sesi, cache offline, antrean
/// check-in, serta menjalankan sinkronisasi otomatis di background.
class OperatorController extends ChangeNotifier with WidgetsBindingObserver {
  OperatorController({
    required this.api,
    required this.user,
    OfflineStore? offlineStore,
  }) : _offlineStore = offlineStore ?? OfflineStore();

  final ApiClient api;
  final AuthUser user;
  final OfflineStore _offlineStore;

  List<OperatorEvent> events = const [];
  List<AttendanceRow> recentAttendances = const [];
  List<PendingCheckin> pending = const [];
  String? selectedEventId;
  String? selectedSessionId;
  String? error;
  bool loading = true;
  bool offline = false;
  bool syncing = false;
  bool probing = false;
  bool sessionExpired = false;

  PendingCheckin? lastSyncedPending;
  AttendanceResult? lastSyncedResult;

  Timer? _syncTimer;
  bool _started = false;
  bool _disposed = false;

  OperatorEvent? get selectedEvent {
    for (final event in events) {
      if (event.id == selectedEventId) {
        return event;
      }
    }
    return null;
  }

  OperatorSession? get selectedSession {
    final event = selectedEvent;
    if (event == null) return null;
    for (final session in event.sessions) {
      if (session.id == selectedSessionId) {
        return session;
      }
    }
    return null;
  }

  bool get hasPending => pending.isNotEmpty;

  Future<void> start() async {
    if (_started) return;
    _started = true;
    WidgetsBinding.instance.addObserver(this);
    _syncTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_disposed) return;
      if (offline) {
        unawaited(probeConnection());
      } else if (hasPending && !syncing) {
        unawaited(attemptSync(silent: true));
      }
    });
    await loadContext();
  }

  @override
  void dispose() {
    _disposed = true;
    _syncTimer?.cancel();
    if (_started) {
      WidgetsBinding.instance.removeObserver(this);
    }
    super.dispose();
  }

  void _notify() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) {
      return;
    }

    if (offline) {
      unawaited(probeConnection());
    } else if (hasPending && !syncing) {
      unawaited(attemptSync(silent: true));
    }
  }

  Future<void> loadContext({bool showSpinner = true}) async {
    if (showSpinner) {
      loading = true;
      error = null;
      _notify();

      // Tampilkan cache lebih dulu agar aplikasi tetap responsif saat offline.
      final cached = await _offlineStore.loadContext(user.id);
      if (cached.isNotEmpty) {
        events = cached;
        loading = false;
        _restoreSelection();
        _notify();
        await refreshPending();
      }
    }

    try {
      final fresh = await api.fetchOperatorContext();
      await _offlineStore.saveContext(user.id, fresh);

      events = fresh;
      offline = false;
      error = null;
      loading = false;
      _restoreSelection();
      _notify();

      await refreshPending();
      await fetchRecent();
      await attemptSync(silent: true);
    } on ApiException catch (exception) {
      if (exception.status == 401) {
        _flagSessionExpired();
        return;
      }

      if (exception.isNetworkError) {
        final cached = await _offlineStore.loadContext(user.id);

        if (cached.isNotEmpty) {
          events = cached;
          offline = true;
          error = null;
          loading = false;
          _restoreSelection();
          _notify();
          await refreshPending();
          return;
        }
      }

      error = exception.message;
      offline = exception.isNetworkError;
      loading = false;
      _notify();
    } catch (_) {
      final cached = await _offlineStore.loadContext(user.id);

      if (cached.isNotEmpty) {
        events = cached;
        offline = true;
        error = null;
        loading = false;
        _restoreSelection();
        _notify();
        await refreshPending();
        return;
      }

      error = 'Tidak dapat memuat event. Periksa koneksi dan server.';
      loading = false;
      _notify();
    }
  }

  void _restoreSelection() {
    if (events.isEmpty) {
      selectedEventId = null;
      selectedSessionId = null;
      return;
    }

    OperatorEvent? event;
    for (final item in events) {
      if (item.id == selectedEventId) {
        event = item;
        break;
      }
    }

    if (event == null) {
      for (final item in events) {
        if (item.sessions.isNotEmpty) {
          event = item;
          break;
        }
      }
    }
    event ??= events.first;

    selectedEventId = event.id;

    if (event.sessions.isEmpty) {
      selectedSessionId = null;
      return;
    }

    OperatorSession? session;
    for (final item in event.sessions) {
      if (item.id == selectedSessionId) {
        session = item;
        break;
      }
    }

    selectedSessionId = (session ?? event.sessions.first).id;
  }

  Future<void> probeConnection() async {
    if (probing) return;
    probing = true;

    try {
      final fresh = await api.fetchOperatorContext();
      await _offlineStore.saveContext(user.id, fresh);

      events = fresh;
      offline = false;
      error = null;
      _restoreSelection();
      _notify();

      await refreshPending();
      await fetchRecent();
      await attemptSync(silent: true);
    } on ApiException catch (exception) {
      if (exception.status == 401) {
        _flagSessionExpired();
        return;
      }
      if (exception.isNetworkError) {
        offline = true;
        _notify();
      }
    } catch (_) {
      // Tetap offline; coba lagi pada interval berikutnya.
    } finally {
      probing = false;
      _notify();
    }
  }

  Future<void> fetchRecent() async {
    final event = selectedEvent;
    final session = selectedSession;
    if (event == null || session == null || offline) {
      return;
    }

    try {
      final rows = await api.fetchSessionAttendances(
        eventId: event.id,
        sessionId: session.id,
      );
      recentAttendances = rows;
      offline = false;
      _notify();
    } on ApiException catch (exception) {
      if (exception.status == 401) {
        _flagSessionExpired();
        return;
      }
      if (exception.isNetworkError) {
        offline = true;
        _notify();
      }
      // Daftar recent bukan alur kritis; biarkan data terakhir tetap tampil.
    } catch (_) {
      // Daftar recent bukan alur kritis; biarkan data terakhir tetap tampil.
    }
  }

  Future<void> refreshPending() async {
    pending = await _offlineStore.loadQueue(user.id);
    _notify();
  }

  Future<void> selectEvent(String? eventId) async {
    if (eventId == null) return;
    final event = events.firstWhere((item) => item.id == eventId);
    final session = event.sessions.isNotEmpty ? event.sessions.first : null;

    selectedEventId = event.id;
    selectedSessionId = session?.id;
    recentAttendances = const [];
    _notify();

    if (session == null) return;
    await fetchRecent();
  }

  Future<void> selectSession(String? sessionId) async {
    if (sessionId == null) return;
    selectedSessionId = sessionId;
    recentAttendances = const [];
    _notify();
    await fetchRecent();
  }

  Future<AttendancePreview> previewAttendance(String token) async {
    final session = selectedSession;
    if (session == null) {
      throw const ApiException(
        status: 0,
        code: 'SESSION_REQUIRED',
        message: 'Pilih sesi terlebih dahulu.',
      );
    }

    try {
      final preview = await api.previewAttendance(
        sessionId: session.id,
        qrToken: token,
      );
      offline = false;
      _notify();
      return preview;
    } on ApiException catch (exception) {
      if (exception.status == 401) {
        _flagSessionExpired();
      }
      rethrow;
    }
  }

  void markOffline() {
    if (offline) return;
    offline = true;
    _notify();
  }

  Future<AttendanceResult> checkIn(String token) async {
    final session = selectedSession;
    if (session == null) {
      throw const ApiException(
        status: 0,
        code: 'SESSION_REQUIRED',
        message: 'Pilih sesi terlebih dahulu.',
      );
    }

    AttendanceResult result;
    try {
      result = await api.verifyAttendance(
        sessionId: session.id,
        qrToken: token,
      );
    } on ApiException catch (exception) {
      if (exception.status == 401) {
        _flagSessionExpired();
      }
      rethrow;
    }

    final duplicates = pending
        .where((item) => item.sessionId == session.id && item.qrToken == token)
        .toList();
    for (final item in duplicates) {
      await _offlineStore.remove(item.id);
    }
    if (duplicates.isNotEmpty) {
      await refreshPending();
    }

    offline = false;
    await fetchRecent();
    return result;
  }

  Future<PendingCheckin> queueCheckin(String token) async {
    final event = selectedEvent;
    final session = selectedSession;
    if (event == null || session == null) {
      throw const ApiException(
        status: 0,
        code: 'SESSION_REQUIRED',
        message: 'Pilih event dan sesi terlebih dahulu.',
      );
    }

    final item = PendingCheckin(
      id: '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 31)}',
      operatorId: user.id,
      eventId: event.id,
      eventName: event.name,
      sessionId: session.id,
      sessionName: session.name,
      qrToken: token,
      queuedAt: DateTime.now().toIso8601String(),
    );

    await _offlineStore.enqueue(item);
    await refreshPending();
    offline = true;
    _notify();
    unawaited(attemptSync(silent: true));
    return item;
  }

  Future<void> attemptSync({bool silent = false}) async {
    if (syncing || pending.isEmpty) {
      return;
    }

    syncing = true;
    _notify();

    var synced = 0;
    var failed = 0;
    var networkLost = false;
    var reachedServer = false;
    var expired = false;
    String? failureMessage;

    for (final item in List<PendingCheckin>.of(pending)) {
      try {
        final result = await api.verifyAttendance(
          sessionId: item.sessionId,
          qrToken: item.qrToken,
        );
        reachedServer = true;
        await _offlineStore.remove(item.id);
        synced += 1;
        lastSyncedPending = item;
        lastSyncedResult = result;
      } on ApiException catch (exception) {
        if (exception.isNetworkError) {
          networkLost = true;
          break;
        }

        reachedServer = true;

        if (exception.status == 401) {
          expired = true;
          failureMessage =
              'Sesi login berakhir. Masuk kembali untuk menyinkronkan.';
          break;
        }

        if (exception.code == 'ALREADY_CHECKED_IN') {
          await _offlineStore.remove(item.id);
          synced += 1;
          lastSyncedPending = item;
          lastSyncedResult = null;
          continue;
        }

        await _offlineStore.remove(item.id);
        failed += 1;
        failureMessage ??= exception.message;
      } catch (_) {
        networkLost = true;
        break;
      }
    }

    if (reachedServer) {
      offline = false;
    }
    if (networkLost) {
      offline = true;
    }

    await refreshPending();

    if (synced > 0 && !offline) {
      await fetchRecent();
    }

    syncing = false;
    _notify();

    if (expired) {
      _flagSessionExpired();
      return;
    }

    if (failed > 0 && !silent) {
      error = failureMessage;
      _notify();
    }
  }

  void _flagSessionExpired() {
    if (sessionExpired) return;
    sessionExpired = true;
    _notify();
  }
}
