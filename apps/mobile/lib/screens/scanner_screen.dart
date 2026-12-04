import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../api_client.dart';
import '../models.dart';
import 'login_screen.dart';

class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key, required this.api, required this.user});

  final ApiClient api;
  final AuthUser user;

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  final _manualTokenController = TextEditingController();
  final _scannerController = MobileScannerController(
    formats: const [BarcodeFormat.qrCode],
    detectionSpeed: DetectionSpeed.noDuplicates,
  );

  List<OperatorEvent> _events = const [];
  List<AttendanceRow> _recentAttendances = const [];
  String? _selectedEventId;
  String? _selectedSessionId;
  String? _error;
  String? _scanError;
  AttendanceResult? _result;
  bool _loading = true;
  bool _processing = false;
  bool _paused = false;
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
    _loadContext();
  }

  @override
  void dispose() {
    _manualTokenController.dispose();
    _scannerController.dispose();
    super.dispose();
  }

  Future<void> _loadContext() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final events = await widget.api.fetchOperatorContext();
      OperatorEvent? firstEvent;
      for (final event in events) {
        if (event.sessions.isNotEmpty) {
          firstEvent = event;
          break;
        }
      }
      final firstSession = firstEvent != null && firstEvent.sessions.isNotEmpty
          ? firstEvent.sessions.first
          : null;

      if (!mounted) return;
      setState(() {
        _events = events;
        _selectedEventId = firstEvent?.id;
        _selectedSessionId = firstSession?.id;
        _loading = false;
      });

      if (firstEvent != null && firstSession != null) {
        await _fetchRecent();
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Tidak dapat memuat event. Periksa koneksi dan server.';
        _loading = false;
      });
    }
  }

  Future<void> _fetchRecent() async {
    final event = _selectedEvent;
    final session = _selectedSession;
    if (event == null || session == null) {
      if (mounted) {
        setState(() => _recentAttendances = const []);
      }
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
      // Daftar recent bukan alur kritis; biarkan kosong.
    }
  }

  Future<void> _selectEvent(String? eventId) async {
    if (eventId == null) return;
    final event = _events.firstWhere((item) => item.id == eventId);
    final session = event.sessions.isNotEmpty ? event.sessions.first : null;

    setState(() {
      _selectedEventId = event.id;
      _selectedSessionId = session?.id;
      _result = null;
      _scanError = null;
      _paused = false;
    });

    await _scannerController.start();
    await _fetchRecent();
  }

  Future<void> _selectSession(String? sessionId) async {
    if (sessionId == null) return;
    setState(() {
      _selectedSessionId = sessionId;
      _result = null;
      _scanError = null;
      _paused = false;
    });
    await _scannerController.start();
    await _fetchRecent();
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

  Future<void> _verifyToken(String raw) async {
    if (_processing) return;
    final session = _selectedSession;
    if (session == null) return;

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
      _scanError = null;
    });

    await _scannerController.stop();

    try {
      final result = await widget.api.verifyAttendance(
        sessionId: session.id,
        qrToken: token,
      );
      if (!mounted) return;
      setState(() {
        _result = result;
        _processing = false;
      });
      await _fetchRecent();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _scanError = error.message;
        _processing = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _scanError = 'Tidak dapat memverifikasi QR. Coba lagi.';
        _processing = false;
      });
    }
  }

  void _onDetect(BarcodeCapture capture) {
    if (_processing || _paused) return;
    if (capture.barcodes.isEmpty) return;
    final raw = capture.barcodes.first.rawValue;
    if (raw == null || raw.isEmpty) return;
    _verifyToken(raw);
  }

  Future<void> _resumeScanner() async {
    setState(() {
      _paused = false;
      _result = null;
      _scanError = null;
    });
    await _scannerController.start();
  }

  Future<void> _logout() async {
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final event = _selectedEvent;
    final session = _selectedSession;

    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'Check-in Scanner',
          style: TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: Center(
              child: Text(
                widget.user.name,
                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
            ),
          ),
          IconButton(
            tooltip: 'Keluar',
            onPressed: _logout,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadContext,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 80),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_error != null)
              _buildError(theme)
            else if (_events.isEmpty)
              _buildNoEvents(theme)
            else ...[
              _buildContextCard(theme, event),
              const SizedBox(height: 14),
              if (session == null)
                _buildNoSession(theme)
              else ...[
                _buildScannerCard(theme),
                const SizedBox(height: 14),
                if (_result != null) _buildResultCard(theme, _result!),
                if (_scanError != null) _buildScanError(theme, _scanError!),
                const SizedBox(height: 4),
                _buildManualFallback(theme),
                const SizedBox(height: 14),
                _buildRecentCard(theme),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildError(ThemeData theme) {
    return Card(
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
    );
  }

  Widget _buildNoEvents(ThemeData theme) {
    return Card(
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

  Widget _buildContextCard(ThemeData theme, OperatorEvent? event) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Event & sesi',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFEEF2FF),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    widget.user.isSuperAdmin ? 'Super Admin' : 'Operator',
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF4338CA),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: event?.id,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Event',
                prefixIcon: Icon(Icons.event_outlined),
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
              initialValue: _selectedSessionId,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Sesi',
                prefixIcon: Icon(Icons.schedule_outlined),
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
            if (_selectedSession != null) ...[
              const SizedBox(height: 10),
              Text(
                '${_formatDateTime(_selectedSession!.startsAt)} — ${_formatDateTime(_selectedSession!.endsAt)}',
                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
              ),
              Text(
                'Check-in: ${_selectedSession!.checkinOpensAt == null ? '—' : _formatDateTime(_selectedSession!.checkinOpensAt!)}'
                ' s.d. ${_selectedSession!.checkinClosesAt == null ? '—' : _formatDateTime(_selectedSession!.checkinClosesAt!)}',
                style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildScannerCard(ThemeData theme) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            height: 280,
            color: Colors.black,
            child: _paused
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.qr_code_scanner,
                          size: 52,
                          color: Colors.white54,
                        ),
                        const SizedBox(height: 12),
                        FilledButton.icon(
                          onPressed: _processing ? null : _resumeScanner,
                          icon: const Icon(Icons.qr_code_scanner),
                          label: const Text('Scan Lagi'),
                        ),
                      ],
                    ),
                  )
                : Stack(
                    fit: StackFit.expand,
                    children: [
                      MobileScanner(
                        controller: _scannerController,
                        onDetect: _onDetect,
                        errorBuilder: (context, error) {
                          return const Center(
                            child: Padding(
                              padding: EdgeInsets.all(20),
                              child: Text(
                                'Kamera tidak tersedia atau izin ditolak. Gunakan input token manual di bawah.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: Colors.white70,
                                  height: 1.5,
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                      IgnorePointer(
                        child: Container(
                          margin: const EdgeInsets.all(36),
                          decoration: BoxDecoration(
                            border: Border.all(
                              color: const Color(0xFF818CF8),
                              width: 3,
                            ),
                            borderRadius: BorderRadius.circular(24),
                          ),
                        ),
                      ),
                    ],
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
                  const Icon(
                    Icons.qr_code_2,
                    size: 20,
                    color: Color(0xFF4F46E5),
                  ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _processing
                        ? 'Memverifikasi QR...'
                        : 'Arahkan kamera ke QR tiket peserta.',
                    style: const TextStyle(
                      fontSize: 13,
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

  Widget _buildResultCard(ThemeData theme, AttendanceResult result) {
    return Card(
      color: const Color(0xFFECFDF5),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFFA7F3D0)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.check_circle, color: Color(0xFF059669)),
                SizedBox(width: 8),
                Text(
                  'Check-in berhasil',
                  style: TextStyle(
                    color: Color(0xFF065F46),
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              result.participantName,
              style: theme.textTheme.titleLarge?.copyWith(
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
              style: const TextStyle(fontSize: 12, color: Color(0xFF047857)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildScanError(ThemeData theme, String message) {
    return Card(
      color: const Color(0xFFFFF1F2),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFFFECDD3)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.error_outline, color: Color(0xFFE11D48)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Check-in gagal',
                    style: theme.textTheme.titleSmall?.copyWith(
                      color: const Color(0xFF9F1239),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    message,
                    style: const TextStyle(
                      color: Color(0xFF9F1239),
                      fontSize: 13,
                      height: 1.5,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildManualFallback(ThemeData theme) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Row(
              children: [
                Icon(
                  Icons.keyboard_outlined,
                  size: 18,
                  color: Color(0xFF4F46E5),
                ),
                SizedBox(width: 8),
                Text(
                  'Input token manual',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _manualTokenController,
              decoration: const InputDecoration(
                hintText: 'Tempel token atau URL QR',
                isDense: true,
              ),
              onSubmitted: (value) {
                if (value.trim().isNotEmpty) _verifyToken(value);
              },
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _processing
                  ? null
                  : () {
                      final value = _manualTokenController.text.trim();
                      if (value.isNotEmpty) _verifyToken(value);
                    },
              icon: const Icon(Icons.send_outlined),
              label: const Text('Verifikasi Token'),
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
                  size: 18,
                  color: Color(0xFF059669),
                ),
                const SizedBox(width: 8),
                Text(
                  'Check-in terbaru',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const Spacer(),
                Text(
                  '${_recentAttendances.length}',
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF64748B),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (_recentAttendances.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  'Belum ada check-in pada sesi ini.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                ),
              )
            else
              ..._recentAttendances
                  .take(5)
                  .map(
                    (row) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.check_circle_outline,
                            size: 16,
                            color: Color(0xFF10B981),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  row.participantName,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  '${row.registrationNumber} · ${row.method == 'qr' ? 'QR' : 'Manual'}',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: Color(0xFF94A3B8),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Text(
                            DateFormat('HH:mm').format(
                              DateTime.tryParse(row.checkedInAt)?.toLocal() ??
                                  DateTime.now(),
                            ),
                            style: const TextStyle(
                              fontSize: 11,
                              color: Color(0xFF64748B),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
          ],
        ),
      ),
    );
  }
}
