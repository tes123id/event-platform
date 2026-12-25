import 'dart:async';

import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../app_dialog.dart';

import 'package:mobile_scanner/mobile_scanner.dart';

import '../api_client.dart';
import '../models.dart';
import '../operator_controller.dart';

/// Halaman khusus untuk memindai QR peserta.
///
/// Scan hanya menampilkan pratinjau data peserta. Check-in baru dicatat
/// setelah operator menekan tombol konfirmasi.
class ScannerPage extends StatefulWidget {
  const ScannerPage({super.key, required this.controller});

  final OperatorController controller;

  @override
  State<ScannerPage> createState() => _ScannerPageState();
}

class _ScannerPageState extends State<ScannerPage> {
  static const _brand = Color(0xFF4F46E5);

  final _manualTokenController = TextEditingController();
  final _scannerController = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );

  AttendancePreview? _preview;
  AttendanceResult? _result;
  PendingCheckin? _queued;
  String? _error;
  String? _offlineToken;
  String? _scannedToken;
  String? _cameraError;
  bool _processing = false;
  bool _paused = false;
  String? _lastToken;
  DateTime? _lastScanAt;

  OperatorController get _controller => widget.controller;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onControllerChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        unawaited(_startCamera());
      }
    });
  }

  @override
  void dispose() {
    _controller.removeListener(_onControllerChanged);
    _manualTokenController.dispose();
    _scannerController.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _startCamera() async {
    if (_controller.selectedSession == null) return;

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

    final event = _controller.selectedEvent;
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

  void _onDetect(BarcodeCapture capture) {
    if (_processing || _paused || _controller.sessionExpired) return;
    if (capture.barcodes.isEmpty) return;
    final raw = capture.barcodes.first.rawValue;
    if (raw == null || raw.isEmpty) return;
    unawaited(_verifyToken(raw));
  }

  Future<void> _verifyToken(String raw) async {
    if (_processing || _controller.sessionExpired) return;
    if (_controller.selectedSession == null) return;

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
      _preview = null;
      _result = null;
      _queued = null;
      _offlineToken = null;
      _error = null;
      _scannedToken = token;
    });

    await _scannerController.stop();

    if (_controller.offline) {
      await _probeBeforePreview(token);
      return;
    }

    await _previewToken(token);
  }

  Future<void> _probeBeforePreview(String token) async {
    await _controller.probeConnection();
    if (!mounted) return;

    if (_controller.offline) {
      setState(() {
        _processing = false;
        _offlineToken = token;
      });
      return;
    }

    await _previewToken(token);
  }

  Future<void> _previewToken(String token) async {
    try {
      final preview = await _controller.previewAttendance(token);
      await HapticFeedback.lightImpact();
      await SystemSound.play(SystemSoundType.click);

      if (!mounted) return;
      setState(() {
        _preview = preview;
        _processing = false;
        _error = null;
      });
    } on ApiException catch (exception) {
      if (!mounted) return;

      if (exception.status == 401) {
        setState(() => _processing = false);
        return;
      }

      if (exception.isNetworkError) {
        _controller.markOffline();
        await HapticFeedback.mediumImpact();
        if (!mounted) return;
        setState(() {
          _offlineToken = token;
          _processing = false;
        });
        return;
      }

      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _error = exception.message;
        _processing = false;
      });
    } catch (_) {
      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _error = 'Tidak dapat memverifikasi QR. Coba lagi.';
        _processing = false;
      });
    }
  }

  Future<void> _confirmCheckIn() async {
    final preview = _preview;
    final token = _scannedToken;
    if (preview == null || token == null || _processing) return;

    setState(() {
      _processing = true;
      _error = null;
    });

    try {
      final result = await _controller.checkIn(token);
      await HapticFeedback.mediumImpact();
      await SystemSound.play(SystemSoundType.click);

      if (!mounted) return;
      setState(() {
        _result = result;
        _preview = null;
        _processing = false;
        _paused = true;
      });
      _manualTokenController.clear();
    } on ApiException catch (exception) {
      if (!mounted) return;

      if (exception.status == 401) {
        setState(() => _processing = false);
        return;
      }

      if (exception.isNetworkError) {
        _controller.markOffline();
        await _queueToken(token);
        return;
      }

      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _error = exception.message;
        _processing = false;
      });
    } catch (_) {
      await HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() {
        _error = 'Check-in gagal. Coba lagi.';
        _processing = false;
      });
    }
  }

  Future<void> _queueToken(String token) async {
    try {
      final item = await _controller.queueCheckin(token);
      await HapticFeedback.mediumImpact();

      if (!mounted) return;
      setState(() {
        _queued = item;
        _preview = null;
        _offlineToken = null;
        _result = null;
        _error = null;
        _processing = false;
        _paused = true;
      });
      _manualTokenController.clear();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Gagal menyimpan check-in offline. Coba lagi.';
        _processing = false;
      });
    }
  }

  Future<void> _resumeScanner() async {
    _lastToken = null;
    _lastScanAt = null;
    setState(() {
      _paused = false;
      _preview = null;
      _result = null;
      _queued = null;
      _offlineToken = null;
      _error = null;
      _cameraError = null;
      _processing = false;
      _scannedToken = null;
    });
    await _startCamera();
  }

  Future<void> _retryScannedToken() async {
    final token = _scannedToken;
    if (token == null) return;
    await _resumeScanner();
    await _verifyToken(token);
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

  Future<void> _openManualToken() async {
    final controller = TextEditingController(text: _manualTokenController.text);
    final value = await showAppDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Input token manual'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(
            hintText: 'Tempel token atau URL QR',
            prefixIcon: Icon(Icons.link),
          ),
          onSubmitted: (text) => Navigator.of(dialogContext).pop(text),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(controller.text),
            child: const Text('Verifikasi'),
          ),
        ],
      ),
    );
    controller.dispose();

    if (!mounted || value == null || value.trim().isEmpty) return;
    _manualTokenController.text = value;
    await _resumeScanner();
    await _verifyToken(value);
  }

  String _formatDateTime(String value) {
    final date = DateTime.tryParse(value)?.toLocal();
    if (date == null) return value;
    return DateFormat('dd MMM yyyy, HH:mm', 'id_ID').format(date);
  }

  @override
  Widget build(BuildContext context) {
    final session = _controller.selectedSession;
    final event = _controller.selectedEvent;

    return Scaffold(
      backgroundColor: const Color(0xFF0B1120),
      appBar: AppBar(
        backgroundColor: const Color(0xFF0B1120),
        foregroundColor: Colors.white,
        titleSpacing: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Scan QR peserta',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17),
            ),
            Text(
              session == null
                  ? 'Pilih sesi di beranda'
                  : '${event?.name ?? ''} · ${session.name}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                color: Color(0xFF94A3B8),
                fontWeight: FontWeight.w400,
              ),
            ),
          ],
        ),
        actions: [
          ValueListenableBuilder<MobileScannerState>(
            valueListenable: _scannerController,
            builder: (context, state, _) {
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: 'Senter',
                    onPressed: state.isRunning ? _toggleTorch : null,
                    icon: Icon(
                      state.torchState == TorchState.on
                          ? Icons.flash_on
                          : Icons.flash_off,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Ganti kamera',
                    onPressed: state.isRunning ? _switchCamera : null,
                    icon: const Icon(Icons.cameraswitch_outlined),
                  ),
                ],
              );
            },
          ),
          IconButton(
            tooltip: 'Input token manual',
            onPressed: _processing ? null : _openManualToken,
            icon: const Icon(Icons.keyboard_outlined),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            if (_controller.offline) _buildOfflineBanner(),
            Expanded(child: _buildCamera(session)),
            _buildBottomPanel(session),
          ],
        ),
      ),
    );
  }

  Widget _buildOfflineBanner() {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
      decoration: BoxDecoration(
        color: const Color(0xFF422006),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF854D0E)),
      ),
      child: const Row(
        children: [
          Icon(Icons.cloud_off, size: 16, color: Color(0xFFFBBF24)),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              'Mode offline — peserta belum bisa diverifikasi. Check-in dapat disimpan dan disinkronkan nanti.',
              style: TextStyle(
                fontSize: 11,
                height: 1.4,
                color: Color(0xFFFDE68A),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCamera(OperatorSession? session) {
    if (session == null) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Pilih event dan sesi terlebih dahulu di halaman beranda.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white70, height: 1.5),
          ),
        ),
      );
    }

    final isOpen = _isSessionOpen(session);

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(24),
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
                    margin: const EdgeInsets.all(42),
                    decoration: BoxDecoration(
                      border: Border.all(
                        color: const Color(0xFF818CF8),
                        width: 3,
                      ),
                      borderRadius: BorderRadius.circular(28),
                    ),
                  ),
                ),
                Align(
                  alignment: Alignment.bottomCenter,
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 10,
                    ),
                    color: Colors.black.withValues(alpha: 0.55),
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
                  color: const Color(0xE6020617),
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (_processing)
                          const SizedBox(
                            width: 34,
                            height: 34,
                            child: CircularProgressIndicator(
                              strokeWidth: 3,
                              color: Colors.white,
                            ),
                          )
                        else
                          Icon(
                            _result != null
                                ? Icons.check_circle_outline
                                : _preview != null
                                ? Icons.badge_outlined
                                : Icons.qr_code_scanner,
                            size: 44,
                            color: Colors.white54,
                          ),
                        const SizedBox(height: 10),
                        Text(
                          _processing
                              ? 'Memverifikasi QR...'
                              : _result != null
                              ? 'Check-in berhasil'
                              : _preview != null
                              ? 'Peserta ditemukan'
                              : 'Pemindaian dijeda',
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBottomPanel(OperatorSession? session) {
    return Container(
      width: double.infinity,
      constraints: const BoxConstraints(maxHeight: 330),
      decoration: const BoxDecoration(
        color: Color(0xFF0F172A),
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
        child: _panelContent(session),
      ),
    );
  }

  Widget _panelContent(OperatorSession? session) {
    if (_processing) {
      return _statusCard(
        icon: const SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
        title: 'Memproses...',
        message: 'Mohon tunggu sebentar.',
      );
    }

    if (_result != null) {
      final result = _result!;
      return _darkOutcomeCard(
        background: const Color(0xFF052E2B),
        border: const Color(0xFF065F46),
        icon: Icons.check_circle,
        iconColor: const Color(0xFF34D399),
        title: 'Check-in berhasil',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _participantHeader(
              result.participantName,
              result.registrationNumber,
            ),
            const SizedBox(height: 8),
            Text(
              '${result.sessionName} · ${_formatDateTime(result.checkedInAt)}',
              style: const TextStyle(fontSize: 11, color: Color(0xFF6EE7B7)),
            ),
            const SizedBox(height: 14),
            _primaryButton(
              icon: Icons.qr_code_scanner,
              label: 'Scan peserta berikutnya',
              onPressed: _resumeScanner,
            ),
          ],
        ),
      );
    }

    if (_queued != null) {
      final syncedResult = _controller.lastSyncedPending?.id == _queued!.id
          ? _controller.lastSyncedResult
          : null;

      if (syncedResult != null) {
        return _darkOutcomeCard(
          background: const Color(0xFF052E2B),
          border: const Color(0xFF065F46),
          icon: Icons.sync,
          iconColor: const Color(0xFF34D399),
          title: 'Sinkronisasi berhasil',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _participantHeader(
                syncedResult.participantName,
                syncedResult.registrationNumber,
              ),
              const SizedBox(height: 8),
              Text(
                '${syncedResult.sessionName} · ${_formatDateTime(syncedResult.checkedInAt)}',
                style: const TextStyle(fontSize: 11, color: Color(0xFF6EE7B7)),
              ),
              const SizedBox(height: 14),
              _primaryButton(
                icon: Icons.qr_code_scanner,
                label: 'Scan peserta berikutnya',
                onPressed: _resumeScanner,
              ),
            ],
          ),
        );
      }

      final stillPending = _controller.pending.any(
        (item) => item.id == _queued!.id,
      );

      return _darkOutcomeCard(
        background: const Color(0xFF3B2A05),
        border: const Color(0xFF854D0E),
        icon: Icons.cloud_upload_outlined,
        iconColor: const Color(0xFFFBBF24),
        title: 'Check-in disimpan',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              stillPending
                  ? 'QR tersimpan di perangkat dan akan disinkronkan otomatis saat koneksi tersedia.'
                  : 'Check-in sudah tersinkronkan ke server.',
              style: const TextStyle(
                fontSize: 12,
                height: 1.5,
                color: Color(0xFFFDE68A),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '${_queued!.sessionName} · ${_formatDateTime(_queued!.queuedAt)}',
              style: const TextStyle(fontSize: 11, color: Color(0xFFFCD34D)),
            ),
            const SizedBox(height: 14),
            _primaryButton(
              icon: Icons.qr_code_scanner,
              label: 'Scan peserta berikutnya',
              onPressed: _resumeScanner,
            ),
          ],
        ),
      );
    }

    if (_offlineToken != null) {
      return _darkOutcomeCard(
        background: const Color(0xFF3B2A05),
        border: const Color(0xFF854D0E),
        icon: Icons.cloud_off_outlined,
        iconColor: const Color(0xFFFBBF24),
        title: 'Tidak dapat memverifikasi peserta',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Data peserta belum bisa ditampilkan saat offline. '
              'Check-in dapat disimpan sekarang dan diverifikasi saat sinkronisasi.',
              style: TextStyle(
                fontSize: 12,
                height: 1.5,
                color: Color(0xFFFDE68A),
              ),
            ),
            const SizedBox(height: 14),
            _primaryButton(
              icon: Icons.cloud_upload_outlined,
              label: 'Simpan check-in offline',
              background: const Color(0xFFF59E0B),
              foreground: const Color(0xFF1F2937),
              onPressed: () => _queueToken(_offlineToken!),
            ),
            const SizedBox(height: 8),
            _secondaryButton(
              icon: Icons.qr_code_scanner,
              label: 'Scan ulang',
              onPressed: _resumeScanner,
            ),
          ],
        ),
      );
    }

    if (_preview != null) {
      final preview = _preview!;
      final alreadyCheckedIn = preview.alreadyCheckedIn;

      return _darkOutcomeCard(
        background: alreadyCheckedIn
            ? const Color(0xFF3B2A05)
            : const Color(0xFF111C44),
        border: alreadyCheckedIn
            ? const Color(0xFF854D0E)
            : const Color(0xFF3730A3),
        icon: alreadyCheckedIn ? Icons.info_outline : Icons.badge_outlined,
        iconColor: alreadyCheckedIn
            ? const Color(0xFFFBBF24)
            : const Color(0xFFA5B4FC),
        title: alreadyCheckedIn
            ? 'Peserta sudah check-in'
            : 'Peserta ditemukan',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _participantHeader(
              preview.participantName,
              preview.registrationNumber,
              email: preview.participantEmail,
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                const Icon(Icons.schedule, size: 13, color: Color(0xFF94A3B8)),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(
                    preview.sessionName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFFCBD5E1),
                    ),
                  ),
                ),
              ],
            ),
            if (alreadyCheckedIn && preview.checkedInAt != null) ...[
              const SizedBox(height: 4),
              Text(
                'Check-in: ${_formatDateTime(preview.checkedInAt!)}',
                style: const TextStyle(fontSize: 11, color: Color(0xFFFCD34D)),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(
                _error!,
                style: const TextStyle(
                  fontSize: 11,
                  height: 1.4,
                  color: Color(0xFFFCA5A5),
                ),
              ),
            ],
            const SizedBox(height: 14),
            if (!alreadyCheckedIn)
              _primaryButton(
                icon: Icons.how_to_reg,
                label: 'Check-in peserta',
                onPressed: _confirmCheckIn,
              )
            else
              _secondaryButton(
                icon: Icons.qr_code_scanner,
                label: 'Scan peserta berikutnya',
                onPressed: _resumeScanner,
              ),
            if (!alreadyCheckedIn) ...[
              const SizedBox(height: 8),
              _secondaryButton(
                icon: Icons.qr_code_scanner,
                label: 'Scan ulang',
                onPressed: _resumeScanner,
              ),
            ],
          ],
        ),
      );
    }

    if (_error != null) {
      return _darkOutcomeCard(
        background: const Color(0xFF3F0A17),
        border: const Color(0xFF9F1239),
        icon: Icons.error_outline,
        iconColor: const Color(0xFFFDA4AF),
        title: 'Scan gagal',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _error!,
              style: const TextStyle(
                fontSize: 12,
                height: 1.5,
                color: Color(0xFFFECDD3),
              ),
            ),
            const SizedBox(height: 14),
            _primaryButton(
              icon: Icons.refresh,
              label: 'Coba lagi',
              onPressed: _scannedToken == null ? null : _retryScannedToken,
            ),
            const SizedBox(height: 8),
            _secondaryButton(
              icon: Icons.qr_code_scanner,
              label: 'Scan ulang',
              onPressed: _resumeScanner,
            ),
          ],
        ),
      );
    }

    return Row(
      children: [
        Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            color: _brand.withValues(alpha: 0.18),
            borderRadius: BorderRadius.circular(13),
          ),
          child: Icon(
            _controller.offline ? Icons.cloud_off : Icons.qr_code_2,
            color: _controller.offline
                ? const Color(0xFFFBBF24)
                : const Color(0xFFA5B4FC),
            size: 22,
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _controller.offline ? 'Mode offline' : 'Scanner siap',
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                session == null
                    ? 'Pilih sesi di beranda untuk mulai scan.'
                    : _controller.offline
                    ? 'Scan akan disimpan di perangkat lalu disinkronkan.'
                    : 'Arahkan kamera ke QR tiket peserta.',
                style: const TextStyle(
                  fontSize: 11,
                  height: 1.4,
                  color: Color(0xFF94A3B8),
                ),
              ),
            ],
          ),
        ),
        TextButton.icon(
          onPressed: _processing ? null : _openManualToken,
          icon: const Icon(Icons.keyboard_outlined, size: 16),
          label: const Text('Token'),
        ),
      ],
    );
  }

  Widget _participantHeader(
    String name,
    String registrationNumber, {
    String? email,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          name,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w700,
            fontSize: 16,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          registrationNumber,
          style: const TextStyle(
            fontFamily: 'monospace',
            fontSize: 12,
            color: Color(0xFF93C5FD),
          ),
        ),
        if (email != null && email.isNotEmpty) ...[
          const SizedBox(height: 2),
          Text(
            email,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
          ),
        ],
      ],
    );
  }

  Widget _darkOutcomeCard({
    required Color background,
    required Color border,
    required IconData icon,
    required Color iconColor,
    required String title,
    required Widget child,
  }) {
    return Container(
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
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    color: iconColor,
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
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

  Widget _statusCard({
    required Widget icon,
    required String title,
    required String message,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF111C44),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFF3730A3)),
      ),
      child: Row(
        children: [
          icon,
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                    fontSize: 13,
                  ),
                ),
                Text(
                  message,
                  style: const TextStyle(
                    fontSize: 11,
                    color: Color(0xFF94A3B8),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _primaryButton({
    required IconData icon,
    required String label,
    required VoidCallback? onPressed,
    Color background = _brand,
    Color foreground = Colors.white,
  }) {
    return SizedBox(
      width: double.infinity,
      child: FilledButton.icon(
        onPressed: onPressed,
        icon: Icon(icon, size: 18),
        label: Text(label),
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(46),
          backgroundColor: background,
          foregroundColor: foreground,
        ),
      ),
    );
  }

  Widget _secondaryButton({
    required IconData icon,
    required String label,
    required VoidCallback? onPressed,
  }) {
    return SizedBox(
      width: double.infinity,
      child: OutlinedButton.icon(
        onPressed: onPressed,
        icon: Icon(icon, size: 18),
        label: Text(label),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(44),
          foregroundColor: const Color(0xFFE2E8F0),
          side: const BorderSide(color: Color(0xFF334155)),
        ),
      ),
    );
  }
}
