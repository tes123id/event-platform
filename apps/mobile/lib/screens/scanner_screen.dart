import 'dart:async';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../api_client.dart';
import '../models.dart';
import '../offline_store.dart';
import 'login_screen.dart';

class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key, required this.api, required this.user});

  final ApiClient api;
  final AuthUser user;

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen>
    with WidgetsBindingObserver {
  static const _brand = Color(0xFF4F46E5);
  static const _brandDark = Color(0xFF3730A3);

  final _manualTokenController = TextEditingController();
  final _scannerController = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  final _offlineStore = OfflineStore();

  List<OperatorEvent> _events = const [];
  List<AttendanceRow> _recentAttendances = const [];
  List<PendingCheckin> _pending = const [];
  String? _selectedEventId;
  String? _selectedSessionId;
  String? _error;
  String? _scanError;
  String? _cameraError;
  AttendanceResult? _result;
  PendingCheckin? _queued;
  Timer? _syncTimer;
  bool _loading = true;
  bool _processing = false;
  bool _paused = false;
  bool _offline = false;
  bool _syncing = false;
  bool _probing = false;
  bool _sessionExpiredHandled = false;
  String? _lastToken;
  DateTime? _lastScanAt;

  OperatorEvent? get _selectedEvent {
    for (final event in _events) {
      if (event.id == _selectedEventId) {
        return event;
      }
    }
    return null;
  }

  OperatorSession? get _selectedSession {
    final event = _selectedEvent;
    if (event == null) return null;
    for (final session in event.sessions) {
      if (session.id == _selectedSessionId) {
        return session;
      }
    }
    return null;
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _syncTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!mounted) return;
      if (_offline) {
        unawaited(_probeConnection());
      } else if (_pending.isNotEmpty && !_syncing) {
        unawaited(_attemptSync(silent: true));
      }
    });
    unawaited(_loadContext());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _syncTimer?.cancel();
    _manualTokenController.dispose();
    _scannerController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) {
      return;
    }

    if (_offline) {
      unawaited(_probeConnection());
    } else if (_pending.isNotEmpty) {
      unawaited(_attemptSync(silent: true));
    }
  }

  Future<void> _loadContext({bool showSpinner = true}) async {
    if (showSpinner && mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });

      // Tampilkan cache lebih dulu agar aplikasi tetap responsif saat offline.
      final cached = await _offlineStore.loadContext(widget.user.id);
      if (cached.isNotEmpty) {
        if (!mounted) return;
        setState(() {
          _events = cached;
          _loading = false;
          _restoreSelection();
        });
        await _refreshPending();
      }
    }

    try {
      final events = await widget.api.fetchOperatorContext();
      await _offlineStore.saveContext(widget.user.id, events);

      if (!mounted) return;
      setState(() {
        _events = events;
        _offline = false;
        _error = null;
        _loading = false;
        _restoreSelection();
      });

      await _refreshPending();
      await _fetchRecent();
      await _attemptSync(silent: true);
    } on ApiException catch (error) {
      if (error.isNetworkError) {
        final cached = await _offlineStore.loadContext(widget.user.id);

        if (cached.isNotEmpty) {
          if (!mounted) return;
          setState(() {
            _events = cached;
            _offline = true;
            _error = null;
            _loading = false;
            _restoreSelection();
          });
          await _refreshPending();
          return;
        }
      }

      if (!mounted) return;
      if (error.status == 401) {
        await _handleSessionExpired();
        return;
      }
      setState(() {
        _error = error.message;
        _offline = error.isNetworkError;
        _loading = false;
      });
    } catch (_) {
      final cached = await _offlineStore.loadContext(widget.user.id);

      if (cached.isNotEmpty) {
        if (!mounted) return;
        setState(() {
          _events = cached;
          _offline = true;
          _error = null;
          _loading = false;
          _restoreSelection();
        });
        await _refreshPending();
        return;
      }

      if (!mounted) return;
      setState(() {
        _error = 'Tidak dapat memuat event. Periksa koneksi dan server.';
        _loading = false;
      });
    }
  }

  void _restoreSelection() {
    if (_events.isEmpty) {
      _selectedEventId = null;
      _selectedSessionId = null;
      return;
    }

    OperatorEvent? event;
    for (final item in _events) {
      if (item.id == _selectedEventId) {
        event = item;
        break;
      }
    }

    if (event == null) {
      for (final item in _events) {
        if (item.sessions.isNotEmpty) {
          event = item;
          break;
        }
      }
    }
    event ??= _events.first;

    _selectedEventId = event.id;

    if (event.sessions.isEmpty) {
      _selectedSessionId = null;
      return;
    }

    OperatorSession? session;
    for (final item in event.sessions) {
      if (item.id == _selectedSessionId) {
        session = item;
        break;
      }
    }

    _selectedSessionId = (session ?? event.sessions.first).id;
  }

  Future<void> _probeConnection() async {
    if (_probing) return;
    _probing = true;

    try {
      final events = await widget.api.fetchOperatorContext();
      await _offlineStore.saveContext(widget.user.id, events);

      if (!mounted) return;
      setState(() {
        _events = events;
        _offline = false;
        _error = null;
        _restoreSelection();
      });

      await _attemptSync(silent: true);
    } on ApiException catch (error) {
      if (mounted && error.isNetworkError) {
        setState(() => _offline = true);
      }
    } catch (_) {
      // Tetap offline; coba lagi pada interval berikutnya.
    } finally {
      _probing = false;
    }
  }

  Future<void> _fetchRecent() async {
    final event = _selectedEvent;
    final session = _selectedSession;
    if (event == null || session == null || _offline) {
      return;
    }

    try {
      final rows = await widget.api.fetchSessionAttendances(
        eventId: event.id,
        sessionId: session.id,
      );
      if (!mounted) return;
      setState(() => _recentAttendances = rows);
    } catch (_) {
      // Daftar recent bukan alur kritis; biarkan data terakhir tetap tampil.
    }
  }

  Future<void> _refreshPending() async {
    final items = await _offlineStore.loadQueue(widget.user.id);
    if (!mounted) return;
    setState(() => _pending = items);
  }

  Future<void> _selectEvent(String? eventId) async {
    if (eventId == null) return;
    final event = _events.firstWhere((item) => item.id == eventId);
    final session = event.sessions.isNotEmpty ? event.sessions.first : null;

    setState(() {
      _selectedEventId = event.id;
      _selectedSessionId = session?.id;
      _result = null;
      _queued = null;
      _scanError = null;
      _cameraError = null;
      _paused = false;
      _recentAttendances = const [];
    });

    if (session == null) {
      await _scannerController.stop();
      return;
    }

    await _startCamera();
    await _fetchRecent();
  }

  Future<void> _selectSession(String? sessionId) async {
    if (sessionId == null) return;
    setState(() {
      _selectedSessionId = sessionId;
      _result = null;
      _queued = null;
      _scanError = null;
      _cameraError = null;
      _paused = false;
      _recentAttendances = const [];
    });
    await _startCamera();
    await _fetchRecent();
  }

  Future<void> _startCamera() async {
    if (_selectedSession == null) return;

    final state = _scannerController.value;
    if (state.isRunning || state.isStarting) {
      return;
    }

    try {
      await _scannerController.start();
      if (mounted && _cameraError != null) {
        setState(() => _cameraError = null);
      }
    } on MobileScannerException catch (error) {
      if (!mounted) return;
      setState(() => _cameraError = _describeCameraError(error));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _cameraError =
            'Kamera tidak dapat dimulai. Gunakan input token manual.';
      });
    }
  }

  String _describeCameraError(MobileScannerException error) {
    switch (error.errorCode) {
      case MobileScannerErrorCode.permissionDenied:
        return 'Izin kamera ditolak. Aktifkan izin kamera untuk aplikasi ini di pengaturan perangkat, lalu buka kembali aplikasi.';
      case MobileScannerErrorCode.unsupported:
        return 'Perangkat ini tidak mendukung pemindaian kamera. Gunakan input token manual.';
      default:
        return 'Kamera tidak dapat dimulai. Gunakan input token manual.';
    }
  }

  String _extractToken(String raw) {
    final value = raw.trim();
    if (value.contains('/q/')) {
      return value.split('/q/').last.split('?').first;
    }

    final uri = Uri.tryParse(value);
    if (uri != null && uri.hasScheme && uri.pathSegments.isNotEmpty) {
      return uri.pathSegments.last;
    }

    return value;
  }

  bool _isSessionOpen(OperatorSession session) {
    if (session.status != 'scheduled') return false;

    final event = _selectedEvent;
    if (event != null &&
        event.status != 'published' &&
        event.status != 'ongoing') {
      return false;
    }

    final now = DateTime.now();
    final opens = DateTime.tryParse(session.checkinOpensAt ?? session.startsAt)
        ?.toLocal();
    final closes = DateTime.tryParse(session.checkinClosesAt ?? session.endsAt)
        ?.toLocal();

    if (opens == null || closes == null) return false;
    return !now.isBefore(opens) && !now.isAfter(closes);
  }

  Future<void> _verifyToken(String raw) async {
    if (_processing) return;
    final event = _selectedEvent;
    final session = _selectedSession;
    if (event == null || session == null) return;

    final token = _extractToken(raw);
    if (token.isEmpty) return;

    final now = DateTime.now();
    if (token == _lastToken &&
        _lastScanAt != null &&
        now.difference(_lastScanAt!) < const Duration(seconds: 3)) {
      return;
    }
    _lastToken = token;
    _lastScanAt = now;

    setState(() {
      _processing = true;
      _paused = true;
      _result = null;
      _queued = null;
      _scanError = null;
    });

    await _scannerController.stop();

    if (_offline) {
      await _queueOffline(event: event, session: session, token: token);
      return;
    }

    try {
      final result = await widget.api.verifyAttendance(
        sessionId: session.id,
        qrToken: token,
      );

      final duplicates = _pending
          .where(
            (item) => item.sessionId == session.id && item.qrToken == token,
          )
          .toList();
      for (final item in duplicates) {
        await _offlineStore.remove(item.id);
      }
      if (duplicates.isNotEmpty) {
        await _refreshPending();
      }

      await HapticFeedback.mediumImpact();
      await SystemSound.play(SystemSoundType.click);

      if (!mounted) return;
      setState(() {
        _result = result;
        _processing = false;
        _offline = false;
      });
      _manualTokenController.clear();
      await _fetchRecent();
      unawaited(_attemptSync(silent: true));
    } on ApiException catch (error) {
      if (error.isNetworkError) {
        await _queueOffline(event: event, session: session, token: token);
        return;
      }

      if (error.status == 401) {
        if (!mounted) return;
        setState(() => _processing = false);
        await _handleSessionExpired();
        return;
      }

      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _scanError = error.message;
        _processing = false;
      });
    } catch (_) {
      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _scanError = 'Tidak dapat memverifikasi QR. Coba lagi.';
        _processing = false;
      });
    }
  }

  Future<void> _queueOffline({
    required OperatorEvent event,
    required OperatorSession session,
    required String token,
  }) async {
    final item = PendingCheckin(
      id: '${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 31)}',
      operatorId: widget.user.id,
      eventId: event.id,
      eventName: event.name,
      sessionId: session.id,
      sessionName: session.name,
      qrToken: token,
      queuedAt: DateTime.now().toIso8601String(),
    );

    await _offlineStore.enqueue(item);
    await _refreshPending();
    await HapticFeedback.mediumImpact();

    if (!mounted) return;
    setState(() {
      _queued = item;
      _result = null;
      _scanError = null;
      _processing = false;
      _paused = true;
      _offline = true;
    });

    _manualTokenController.clear();
    unawaited(_attemptSync(silent: true));
  }

  Future<void> _attemptSync({bool silent = false}) async {
    if (_syncing || _pending.isEmpty) {
      if (!silent && _pending.isEmpty) {
        _showSnack('Tidak ada check-in offline yang menunggu.');
      }
      return;
    }

    setState(() => _syncing = true);

    var synced = 0;
    var failed = 0;
    var networkLost = false;
    var reachedServer = false;
    var sessionExpired = false;
    String? failureMessage;
    AttendanceResult? queuedResult;

    for (final item in List<PendingCheckin>.of(_pending)) {
      try {
        final result = await widget.api.verifyAttendance(
          sessionId: item.sessionId,
          qrToken: item.qrToken,
        );
        reachedServer = true;
        await _offlineStore.remove(item.id);
        synced += 1;
        if (item.id == _queued?.id) {
          queuedResult = result;
        }
      } on ApiException catch (error) {
        if (error.isNetworkError) {
          networkLost = true;
          break;
        }

        reachedServer = true;

        if (error.status == 401) {
          sessionExpired = true;
          failureMessage =
              'Sesi login berakhir. Masuk kembali untuk menyinkronkan.';
          break;
        }

        if (error.code == 'ALREADY_CHECKED_IN') {
          await _offlineStore.remove(item.id);
          synced += 1;
          continue;
        }

        await _offlineStore.remove(item.id);
        failed += 1;
        failureMessage ??= error.message;
      } catch (_) {
        networkLost = true;
        break;
      }
    }

    if (reachedServer) {
      _offline = false;
    }
    if (networkLost) {
      _offline = true;
    }

    await _refreshPending();

    if (synced > 0 && !_offline) {
      await _fetchRecent();
    }

    if (mounted && _queued != null) {
      final stillPending = _pending.any((item) => item.id == _queued!.id);
      if (!stillPending && synced > 0) {
        setState(() {
          _queued = null;
          if (queuedResult != null) {
            _result = queuedResult;
          }
        });
      }
    }

    if (!mounted) return;
    setState(() => _syncing = false);

    if (synced > 0) {
      _showSnack('$synced check-in offline berhasil disinkronkan.');
    }

    if (sessionExpired) {
      await _handleSessionExpired();
      return;
    }

    if (failed > 0) {
      _showSnack(
        failureMessage ?? '$failed check-in gagal disinkronkan.',
        isError: true,
      );
    } else if (!silent && synced == 0 && networkLost) {
      _showSnack(
        'Masih offline. Check-in tetap tersimpan di perangkat.',
        isError: true,
      );
    }
  }

  void _onDetect(BarcodeCapture capture) {
    if (_processing || _paused) return;
    if (capture.barcodes.isEmpty) return;
    final raw = capture.barcodes.first.rawValue;
    if (raw == null || raw.isEmpty) return;
    unawaited(_verifyToken(raw));
  }

  Future<void> _resumeScanner() async {
    _lastToken = null;
    _lastScanAt = null;
    setState(() {
      _paused = false;
      _result = null;
      _queued = null;
      _scanError = null;
      _cameraError = null;
    });
    await _startCamera();
  }

  Future<void> _toggleTorch() async {
    try {
      await _scannerController.toggleTorch();
    } catch (_) {
      // Abaikan jika kamera belum siap.
    }
  }

  Future<void> _switchCamera() async {
    try {
      await _scannerController.switchCamera();
    } catch (_) {
      // Abaikan jika kamera belum siap.
    }
  }

  Future<void> _handleSessionExpired() async {
    if (!mounted || _sessionExpiredHandled) return;
    _sessionExpiredHandled = true;

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: const Text('Sesi login berakhir'),
        content: Text(
          _pending.isEmpty
              ? 'Silakan masuk kembali untuk melanjutkan check-in.'
              : 'Silakan masuk kembali untuk melanjutkan. '
                    '${_pending.length} check-in offline tetap tersimpan di perangkat.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Masuk kembali'),
          ),
        ],
      ),
    );

    await widget.api.clearSession();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => LoginScreen(api: widget.api)),
      (route) => false,
    );
    _sessionExpiredHandled = false;
  }

  Future<void> _logout() async {
    if (_pending.isNotEmpty) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Keluar saat masih ada check-in offline?'),
          content: Text(
            'Masih ada ${_pending.length} check-in yang belum tersinkronkan. '
            'Data tetap tersimpan dan akan disinkronkan saat Anda masuk kembali.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Keluar'),
            ),
          ],
        ),
      );

      if (confirmed != true) return;
    }

    await widget.api.logout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => LoginScreen(api: widget.api)),
      (route) => false,
    );
  }

  String _formatDateTime(String value) {
    final date = DateTime.tryParse(value)?.toLocal();
    if (date == null) return value;
    return DateFormat('dd MMM yyyy, HH:mm', 'id_ID').format(date);
  }

  String _formatTime(String value) {
    final date = DateTime.tryParse(value)?.toLocal();
    if (date == null) return value;
    return DateFormat('HH:mm').format(date);
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      SnackBar(
        content: Text(message),
        behavior: SnackBarBehavior.floating,
        backgroundColor: isError
            ? const Color(0xFFBE123C)
            : const Color(0xFF0F172A),
        margin: const EdgeInsets.all(16),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final event = _selectedEvent;
    final session = _selectedSession;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Check-in Scanner',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
            ),
            Text(
              'Scan QR peserta',
              style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
            ),
          ],
        ),
        actions: [
          if (_offline)
            Padding(
              padding: const EdgeInsets.only(right: 4),
              child: Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFFBEB),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: const Color(0xFFFDE68A)),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.cloud_off, size: 13, color: Color(0xFFB45309)),
                      SizedBox(width: 4),
                      Text(
                        'Offline',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFFB45309),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          IconButton(
            tooltip: 'Keluar',
            onPressed: _logout,
            icon: const Icon(Icons.logout, size: 20),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _events.isEmpty && _error != null
          ? _buildError(theme)
          : _events.isEmpty
          ? _buildNoEvents(theme)
          : RefreshIndicator(
              onRefresh: () => _loadContext(showSpinner: false),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                children: [
                  _buildHero(theme, event, session),
                  const SizedBox(height: 12),
                  _buildContextCard(theme, event),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    _buildErrorBanner(theme),
                  ],
                  if (_offline) ...[
                    const SizedBox(height: 12),
                    _buildOfflineBanner(theme),
                  ],
                  if (event == null || event.sessions.isEmpty) ...[
                    const SizedBox(height: 12),
                    _buildNoSession(theme),
                  ] else if (session != null) ...[
                    const SizedBox(height: 12),
                    _buildScannerCard(theme, session),
                    if (_result != null ||
                        _queued != null ||
                        _scanError != null) ...[
                      const SizedBox(height: 12),
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 220),
                        switchInCurve: Curves.easeOut,
                        switchOutCurve: Curves.easeIn,
                        child: _buildOutcome(theme),
                      ),
                    ],
                    const SizedBox(height: 12),
                    _buildManualFallback(theme),
                  ],
                  if (_pending.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    _buildPendingCard(theme),
                  ],
                  if (session != null) ...[
                    const SizedBox(height: 12),
                    _buildRecentCard(theme),
                  ],
                ],
              ),
            ),
    );
  }

  Widget _buildHero(
    ThemeData theme,
    OperatorEvent? event,
    OperatorSession? session,
  ) {
    final isOpen = session != null && _isSessionOpen(session);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [_brandDark, Color(0xFF6366F1)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
        boxShadow: [
          BoxShadow(
            color: _brand.withValues(alpha: 0.28),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(
                  Icons.qr_code_scanner,
                  color: Colors.white,
                  size: 24,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.user.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      widget.user.isSuperAdmin ? 'Super Admin' : 'Operator',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.72),
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ),
              if (session != null)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: isOpen
                        ? const Color(0xFF10B981).withValues(alpha: 0.22)
                        : Colors.white.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: isOpen
                          ? const Color(0xFF6EE7B7)
                          : Colors.white.withValues(alpha: 0.3),
                    ),
                  ),
                  child: Text(
                    isOpen ? 'Check-in dibuka' : 'Di luar window',
                    style: TextStyle(
                      color: isOpen
                          ? const Color(0xFFD1FAE5)
                          : Colors.white.withValues(alpha: 0.85),
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            event?.name ?? 'Belum ada event',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleMedium?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w700,
              height: 1.3,
            ),
          ),
          if (session != null) ...[
            const SizedBox(height: 4),
            Text(
              session.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.82),
                fontSize: 13,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildOfflineBanner(ThemeData theme) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      decoration: BoxDecoration(
        color: const Color(0xFFFFFBEB),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFFDE68A)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 20,
            color: Color(0xFFB45309),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Mode offline',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF92400E),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  _pending.isEmpty
                      ? 'Koneksi terputus. Scan tetap bisa dilakukan dan akan disimpan di perangkat.'
                      : '${_pending.length} check-in menunggu sinkronisasi otomatis.',
                  style: const TextStyle(
                    fontSize: 11,
                    height: 1.45,
                    color: Color(0xFFB45309),
                  ),
                ),
              ],
            ),
          ),
          TextButton(
            onPressed: _probing ? null : _probeConnection,
            child: Text(_probing ? 'Memeriksa...' : 'Coba lagi'),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner(ThemeData theme) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF1F2),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFFECDD3)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline, size: 20, color: Color(0xFFE11D48)),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              _error!,
              style: const TextStyle(
                fontSize: 11,
                height: 1.45,
                color: Color(0xFF9F1239),
              ),
            ),
          ),
          TextButton(
            onPressed: () => _loadContext(showSpinner: false),
            child: const Text('Muat ulang'),
          ),
        ],
      ),
    );
  }

  Widget _buildContextCard(ThemeData theme, OperatorEvent? event) {
    final session = _selectedSession;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.tune, size: 18, color: _brand),
                const SizedBox(width: 8),
                Text(
                  'Event & sesi',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey('event-${event?.id ?? 'none'}'),
              initialValue: event?.id,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Event',
                prefixIcon: Icon(Icons.event_outlined),
                isDense: true,
              ),
              items: _events
                  .map(
                    (item) => DropdownMenuItem(
                      value: item.id,
                      child: Text(item.name, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: _selectEvent,
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              key: ValueKey('session-${event?.id}-$_selectedSessionId'),
              initialValue: _selectedSessionId,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Sesi',
                prefixIcon: Icon(Icons.schedule_outlined),
                isDense: true,
              ),
              items: (event?.sessions ?? const <OperatorSession>[])
                  .map(
                    (item) => DropdownMenuItem(
                      value: item.id,
                      child: Text(item.name, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: _selectSession,
            ),
            if (session != null) ...[
              const SizedBox(height: 12),
              _infoRow(
                Icons.access_time,
                '${_formatDateTime(session.startsAt)} — ${_formatDateTime(session.endsAt)}',
              ),
              const SizedBox(height: 6),
              _infoRow(
                Icons.how_to_reg_outlined,
                'Check-in ${session.checkinOpensAt == null ? '—' : _formatDateTime(session.checkinOpensAt!)}'
                ' s.d. ${session.checkinClosesAt == null ? '—' : _formatDateTime(session.checkinClosesAt!)}',
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _infoRow(IconData icon, String text) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 14, color: const Color(0xFF94A3B8)),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(
              fontSize: 11,
              height: 1.4,
              color: Color(0xFF64748B),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildScannerCard(ThemeData theme, OperatorSession session) {
    final isOpen = _isSessionOpen(session);

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 10),
            child: Row(
              children: [
                const Icon(Icons.center_focus_strong, size: 18, color: _brand),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Scan QR peserta',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                ValueListenableBuilder<MobileScannerState>(
                  valueListenable: _scannerController,
                  builder: (context, state, _) {
                    return Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: 'Senter',
                          visualDensity: VisualDensity.compact,
                          onPressed: state.isRunning ? _toggleTorch : null,
                          icon: Icon(
                            state.torchState == TorchState.on
                                ? Icons.flash_on
                                : Icons.flash_off,
                            size: 20,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Ganti kamera',
                          visualDensity: VisualDensity.compact,
                          onPressed: state.isRunning ? _switchCamera : null,
                          icon: const Icon(
                            Icons.cameraswitch_outlined,
                            size: 20,
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
          AspectRatio(
            aspectRatio: 1.05,
            child: Container(
              color: const Color(0xFF020617),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  MobileScanner(
                    controller: _scannerController,
                    onDetect: _onDetect,
                    errorBuilder: (context, error) {
                      return Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(
                            _cameraError ?? _describeCameraError(error),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: Colors.white70,
                              height: 1.5,
                              fontSize: 13,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                  if (!_paused) ...[
                    IgnorePointer(
                      child: Container(
                        margin: const EdgeInsets.all(38),
                        decoration: BoxDecoration(
                          border: Border.all(
                            color: const Color(0xFF818CF8),
                            width: 3,
                          ),
                          borderRadius: BorderRadius.circular(26),
                        ),
                      ),
                    ),
                    Align(
                      alignment: Alignment.bottomCenter,
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 8,
                        ),
                        color: Colors.black.withValues(alpha: 0.45),
                        child: Text(
                          isOpen
                              ? 'Arahkan kamera ke QR tiket peserta'
                              : 'Di luar window check-in sesi',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 11,
                          ),
                        ),
                      ),
                    ),
                  ],
                  if (_paused)
                    Container(
                      color: const Color(0xF2020617),
                      child: Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              _queued != null
                                  ? Icons.cloud_upload_outlined
                                  : Icons.qr_code_scanner,
                              size: 46,
                              color: Colors.white54,
                            ),
                            const SizedBox(height: 10),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 24,
                              ),
                              child: Text(
                                _queued != null
                                    ? 'Check-in tersimpan di perangkat'
                                    : 'Scan selesai',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            const SizedBox(height: 14),
                            FilledButton.icon(
                              onPressed: _processing ? null : _resumeScanner,
                              icon: const Icon(Icons.qr_code_scanner, size: 18),
                              label: const Text('Scan Lagi'),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                if (_processing)
                  const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                else
                  Icon(
                    _offline ? Icons.cloud_off : Icons.qr_code_2,
                    size: 20,
                    color: _offline ? const Color(0xFFB45309) : _brand,
                  ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _processing
                        ? 'Memverifikasi QR...'
                        : _offline
                        ? 'Offline — scan akan disimpan di perangkat.'
                        : 'Scanner siap digunakan.',
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF475569),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOutcome(ThemeData theme) {
    if (_result != null) {
      final result = _result!;

      return _outcomeCard(
        key: ValueKey('success-${result.checkedInAt}'),
        background: const Color(0xFFECFDF5),
        border: const Color(0xFFA7F3D0),
        icon: Icons.check_circle,
        iconColor: const Color(0xFF059669),
        title: 'Check-in berhasil',
        titleColor: const Color(0xFF065F46),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              result.participantName,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: const Color(0xFF064E3B),
              ),
            ),
            Text(
              result.registrationNumber,
              style: const TextStyle(
                fontFamily: 'monospace',
                fontSize: 12,
                color: Color(0xFF047857),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '${result.sessionName} · ${_formatDateTime(result.checkedInAt)}',
              style: const TextStyle(fontSize: 11, color: Color(0xFF047857)),
            ),
          ],
        ),
      );
    }

    if (_queued != null) {
      final item = _queued!;

      return _outcomeCard(
        key: ValueKey('queued-${item.id}'),
        background: const Color(0xFFFFFBEB),
        border: const Color(0xFFFDE68A),
        icon: Icons.cloud_upload_outlined,
        iconColor: const Color(0xFFB45309),
        title: 'Check-in disimpan',
        titleColor: const Color(0xFF92400E),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'QR tersimpan di perangkat dan akan disinkronkan otomatis saat koneksi tersedia.',
              style: TextStyle(
                fontSize: 12,
                height: 1.5,
                color: Color(0xFFB45309),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '${item.sessionName} · ${_formatDateTime(item.queuedAt)}',
              style: const TextStyle(fontSize: 11, color: Color(0xFFB45309)),
            ),
          ],
        ),
      );
    }

    if (_scanError != null) {
      return _outcomeCard(
        key: ValueKey('error-$_scanError'),
        background: const Color(0xFFFFF1F2),
        border: const Color(0xFFFECDD3),
        icon: Icons.error_outline,
        iconColor: const Color(0xFFE11D48),
        title: 'Check-in gagal',
        titleColor: const Color(0xFF9F1239),
        child: Text(
          _scanError!,
          style: const TextStyle(
            color: Color(0xFF9F1239),
            fontSize: 12,
            height: 1.5,
          ),
        ),
      );
    }

    return const SizedBox.shrink();
  }

  Widget _outcomeCard({
    required Key key,
    required Color background,
    required Color border,
    required IconData icon,
    required Color iconColor,
    required String title,
    required Color titleColor,
    required Widget child,
  }) {
    return Container(
      key: key,
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, color: iconColor, size: 20),
              const SizedBox(width: 8),
              Text(
                title,
                style: TextStyle(
                  color: titleColor,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          child,
        ],
      ),
    );
  }

  Widget _buildManualFallback(ThemeData theme) {
    return Card(
      child: Theme(
        data: theme.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: const EdgeInsets.symmetric(horizontal: 16),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          leading: const Icon(Icons.keyboard_outlined, size: 20, color: _brand),
          title: const Text(
            'Input token manual',
            style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
          ),
          subtitle: const Text(
            'Gunakan jika kamera tidak tersedia',
            style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
          ),
          children: [
            TextField(
              controller: _manualTokenController,
              decoration: const InputDecoration(
                hintText: 'Tempel token atau URL QR',
                isDense: true,
                prefixIcon: Icon(Icons.link, size: 18),
              ),
              onSubmitted: (value) {
                if (value.trim().isNotEmpty) _verifyToken(value);
              },
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _processing
                    ? null
                    : () {
                        final value = _manualTokenController.text.trim();
                        if (value.isNotEmpty) _verifyToken(value);
                      },
                icon: const Icon(Icons.send_outlined, size: 18),
                label: const Text('Verifikasi Token'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPendingCard(ThemeData theme) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.cloud_upload_outlined,
                  size: 19,
                  color: Color(0xFFB45309),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Menunggu sinkronisasi',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFFBEB),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFFDE68A)),
                  ),
                  child: Text(
                    '${_pending.length}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFFB45309),
                    ),
                  ),
                ),
              ],
            ),
            if (_syncing) ...[
              const SizedBox(height: 10),
              const LinearProgressIndicator(minHeight: 3),
            ],
            const SizedBox(height: 8),
            ..._pending
                .take(4)
                .map(
                  (item) => Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.schedule,
                          size: 15,
                          color: Color(0xFF94A3B8),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item.sessionName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              Text(
                                '${item.eventName} · ${_formatTime(item.queuedAt)}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 10,
                                  color: Color(0xFF94A3B8),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            if (_pending.length > 4)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  '+${_pending.length - 4} check-in lainnya',
                  style: const TextStyle(
                    fontSize: 11,
                    color: Color(0xFF94A3B8),
                  ),
                ),
              ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _syncing ? null : () => _attemptSync(silent: false),
                icon: _syncing
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.sync, size: 18),
                label: Text(
                  _syncing ? 'Menyinkronkan...' : 'Sinkronkan sekarang',
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildRecentCard(ThemeData theme) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.people_outline,
                  size: 19,
                  color: Color(0xFF059669),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Check-in terbaru',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  '${_recentAttendances.length}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF64748B),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (_recentAttendances.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  _offline
                      ? 'Daftar check-in terbaru membutuhkan koneksi.'
                      : 'Belum ada check-in pada sesi ini.',
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF94A3B8),
                  ),
                ),
              )
            else
              ..._recentAttendances.take(5).map((row) {
                final initial = row.participantName.trim().isEmpty
                    ? '?'
                    : row.participantName.trim()[0].toUpperCase();

                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 15,
                        backgroundColor: const Color(0xFFECFDF5),
                        child: Text(
                          initial,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF047857),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              row.participantName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            Text(
                              '${row.registrationNumber} · ${row.method == 'qr' ? 'QR' : 'Manual'}',
                              style: const TextStyle(
                                fontSize: 10,
                                color: Color(0xFF94A3B8),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        _formatTime(row.checkedInAt),
                        style: const TextStyle(
                          fontSize: 11,
                          color: Color(0xFF64748B),
                        ),
                      ),
                    ],
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }

  Widget _buildNoSession(ThemeData theme) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.schedule, color: Color(0xFFD97706)),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Event ini belum memiliki sesi aktif untuk check-in.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: const Color(0xFF92400E),
                  height: 1.5,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildError(ThemeData theme) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                const Icon(
                  Icons.cloud_off_outlined,
                  size: 42,
                  color: Color(0xFFE11D48),
                ),
                const SizedBox(height: 12),
                Text(
                  'Tidak dapat memuat data',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Color(0xFF64748B), height: 1.5),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: _loadContext,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Coba lagi'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildNoEvents(ThemeData theme) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                const Icon(
                  Icons.event_busy_outlined,
                  size: 42,
                  color: Color(0xFF64748B),
                ),
                const SizedBox(height: 12),
                Text(
                  'Belum ada event untuk operator ini',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Pastikan Anda sudah ditugaskan sebagai event staff atau check-in operator.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF64748B), height: 1.5),
                ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: _loadContext,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Muat ulang'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
