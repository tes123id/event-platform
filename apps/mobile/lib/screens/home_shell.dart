import 'dart:async';

import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_version.dart';
import '../models.dart';
import '../operator_controller.dart';
import 'login_screen.dart';
import 'profile_screen.dart';
import 'scanner_page.dart';

/// Shell utama setelah login.
///
/// Beranda dan riwayat berada di balik bottom navigation, sedangkan scanner
/// dibuka sebagai halaman terpisah dari tombol scan di tengah.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.api, required this.user});

  final ApiClient api;
  final AuthUser user;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  static const _brand = Color(0xFF1769FF);
  static const _brandDark = Color(0xFF0B57D0);
  static const _slate = Color(0xFF64748B);

  late final OperatorController _controller;
  int _tab = 0;
  bool _sessionDialogOpen = false;
  bool _exitDialogOpen = false;
  String _versionLabel = '';

  @override
  void initState() {
    super.initState();
    _controller = OperatorController(api: widget.api, user: widget.user);
    _controller.addListener(_onControllerChanged);
    unawaited(_controller.start());
    _loadVersion();
  }

  Future<void> _loadVersion() async {
    final label = await loadAppVersionLabel();
    if (!mounted) return;
    setState(() => _versionLabel = label);
  }

  @override
  void dispose() {
    _controller.removeListener(_onControllerChanged);
    _controller.dispose();
    super.dispose();
  }

  void _onControllerChanged() {
    if (!mounted) return;
    if (_controller.sessionExpired && !_sessionDialogOpen) {
      unawaited(_showSessionExpired());
    }
    setState(() {});
  }

  Future<void> _showSessionExpired() async {
    if (!mounted || _sessionDialogOpen) return;
    _sessionDialogOpen = true;

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Sesi login berakhir'),
        content: Text(
          _controller.hasPending
              ? 'Silakan masuk kembali untuk melanjutkan. '
                    '${_controller.pending.length} check-in offline tetap tersimpan di perangkat.'
              : 'Silakan masuk kembali untuk melanjutkan check-in.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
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
  }

  Future<void> _logout() async {
    final pendingCount = _controller.pending.length;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Logout dari aplikasi?'),
        content: Text(
          pendingCount > 0
              ? 'Anda akan keluar dari akun ${widget.user.email}. '
                    'Masih ada $pendingCount check-in offline yang belum tersinkronkan; '
                    'data tetap tersimpan dan akan disinkronkan saat Anda masuk kembali dengan akun yang sama.'
              : 'Anda akan keluar dari akun ${widget.user.email}. '
                    'Sesi login di perangkat ini akan dicabut.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Logout'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    await widget.api.logout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => LoginScreen(api: widget.api)),
      (route) => false,
    );
  }

  Future<void> _confirmExitApp() async {
    if (_exitDialogOpen) return;
    _exitDialogOpen = true;

    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Keluar dari aplikasi?'),
          content: Text(
            _controller.hasPending
                ? 'Aplikasi Event 123 akan ditutup. '
                      '${_controller.pending.length} check-in offline tetap tersimpan dan akan disinkronkan saat Anda membuka aplikasi kembali.'
                : 'Aplikasi Event 123 akan ditutup. '
                      'Sesi login tetap tersimpan untuk pembukaan berikutnya.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Keluar'),
            ),
          ],
        ),
      );

      if (confirmed == true) {
        await SystemNavigator.pop();
      }
    } finally {
      _exitDialogOpen = false;
    }
  }

  Future<void> _openProfile() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProfileScreen(api: widget.api, user: widget.user),
      ),
    );
  }

  Future<void> _openScanner() async {
    if (_controller.selectedSession == null) {
      _showSnack('Pilih event dan sesi terlebih dahulu.');
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => ScannerPage(controller: _controller)),
    );
  }

  Future<void> _syncNow() async {
    final before = _controller.pending.length;
    await _controller.attemptSync(silent: true);
    if (!mounted) return;
    final remaining = _controller.pending.length;

    if (remaining == 0) {
      _showSnack(
        before == 0
            ? 'Tidak ada check-in offline yang menunggu.'
            : 'Semua check-in offline sudah tersinkronkan.',
      );
      return;
    }

    if (_controller.offline) {
      _showSnack(
        'Masih offline. Check-in tetap tersimpan di perangkat.',
        isError: true,
      );
      return;
    }

    _showSnack(
      '${before - remaining} tersinkronkan, $remaining masih menunggu.',
      isError: remaining > 0,
    );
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
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (_tab == 1) {
          setState(() => _tab = 0);
          return;
        }
        unawaited(_confirmExitApp());
      },
      child: Scaffold(
        appBar: AppBar(
          titleSpacing: 16,
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(18),
            child: Align(
              alignment: Alignment.centerRight,
              child: Padding(
                padding: const EdgeInsets.only(right: 16, bottom: 2),
                child: Text(
                  _versionLabel,
                  style: const TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w500,
                    color: _slate,
                  ),
                ),
              ),
            ),
          ),
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _tab == 0 ? 'Beranda' : 'Riwayat',
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 18,
                ),
              ),
              Text(
                _tab == 0
                    ? 'Check-in peserta event'
                    : 'Daftar check-in pada sesi terpilih',
                style: const TextStyle(
                  fontSize: 11,
                  color: _slate,
                  fontWeight: FontWeight.w400,
                ),
              ),
            ],
          ),
          actions: [
            if (_controller.offline)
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
                        Icon(
                          Icons.cloud_off,
                          size: 13,
                          color: Color(0xFFB45309),
                        ),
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
            PopupMenuButton<String>(
              tooltip: 'Menu',
              icon: const Icon(Icons.more_vert),
              onSelected: (value) {
                if (value == 'profile') {
                  unawaited(_openProfile());
                } else if (value == 'logout') {
                  unawaited(_logout());
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem(
                  value: 'profile',
                  child: Row(
                    children: [
                      Icon(Icons.person_outline, size: 18),
                      SizedBox(width: 10),
                      Text('Akun'),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'logout',
                  child: Row(
                    children: [
                      Icon(Icons.logout, size: 18),
                      SizedBox(width: 10),
                      Text('Logout'),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
        body: IndexedStack(
          index: _tab,
          children: [_buildHomeTab(), _buildHistoryTab()],
        ),
        bottomNavigationBar: _buildBottomNav(),
        floatingActionButton: FloatingActionButton(
          onPressed: _openScanner,
          tooltip: 'Scan QR',
          shape: const CircleBorder(),
          backgroundColor: _brand,
          foregroundColor: Colors.white,
          child: const Icon(Icons.qr_code_scanner, size: 28),
        ),
        floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
      ),
    );
  }

  Widget _buildBottomNav() {
    return BottomAppBar(
      color: Colors.white,
      elevation: 12,
      shadowColor: Colors.black26,
      shape: const CircularNotchedRectangle(),
      notchMargin: 8,
      height: 72,
      padding: EdgeInsets.zero,
      child: Row(
        children: [
          Expanded(
            child: _navButton(
              icon: _tab == 0 ? Icons.home_rounded : Icons.home_outlined,
              label: 'Beranda',
              selected: _tab == 0,
              onTap: () => setState(() => _tab = 0),
            ),
          ),
          const SizedBox(width: 80),
          Expanded(
            child: _navButton(
              icon: _tab == 1 ? Icons.history_rounded : Icons.history,
              label: 'Riwayat',
              selected: _tab == 1,
              onTap: () => setState(() => _tab = 1),
            ),
          ),
        ],
      ),
    );
  }

  Widget _navButton({
    required IconData icon,
    required String label,
    required bool selected,
    required VoidCallback onTap,
  }) {
    final color = selected ? _brand : _slate;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 23, color: color),
          const SizedBox(height: 3),
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHomeTab() {
    if (_controller.loading && _controller.events.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_controller.events.isEmpty && _controller.error != null) {
      return _buildErrorState();
    }

    if (_controller.events.isEmpty) {
      return _buildNoEventsState();
    }

    final event = _controller.selectedEvent;
    final session = _controller.selectedSession;

    return RefreshIndicator(
      onRefresh: () => _controller.loadContext(showSpinner: false),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          _buildHero(event, session),
          const SizedBox(height: 12),
          _buildContextCard(event),
          if (_controller.error != null) ...[
            const SizedBox(height: 12),
            _buildErrorBanner(),
          ],
          if (_controller.offline) ...[
            const SizedBox(height: 12),
            _buildOfflineBanner(),
          ],
          const SizedBox(height: 12),
          _buildStats(event, session),
          const SizedBox(height: 12),
          _buildScanAction(session),
          if (session == null) ...[
            const SizedBox(height: 12),
            _buildNoSession(),
          ],
          if (_controller.hasPending) ...[
            const SizedBox(height: 12),
            _buildPendingCard(),
          ],
          const SizedBox(height: 12),
          _buildRecentPreview(session),
        ],
      ),
    );
  }

  Widget _buildHistoryTab() {
    if (_controller.loading && _controller.events.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_controller.events.isEmpty) {
      return _buildNoEventsState();
    }

    final event = _controller.selectedEvent;
    final session = _controller.selectedSession;
    final rows = _controller.recentAttendances;

    return RefreshIndicator(
      onRefresh: _controller.fetchRecent,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          _buildContextCard(event, compact: true),
          if (_controller.offline) ...[
            const SizedBox(height: 12),
            _buildOfflineBanner(),
          ],
          const SizedBox(height: 12),
          _buildHistorySummary(session, rows.length),
          const SizedBox(height: 12),
          if (rows.isEmpty) _buildEmptyHistory() else _buildHistoryList(rows),
        ],
      ),
    );
  }

  Widget _buildHero(OperatorEvent? event, OperatorSession? session) {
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
            style: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.w700,
              fontSize: 17,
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

  Widget _buildContextCard(OperatorEvent? event, {bool compact = false}) {
    final session = _controller.selectedSession;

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
                  style: Theme.of(context).textTheme.titleSmall
                      ?.copyWith(fontWeight: FontWeight.w700),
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
              items: _controller.events
                  .map(
                    (item) => DropdownMenuItem(
                      value: item.id,
                      child: Text(item.name, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: _controller.selectEvent,
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              key: ValueKey(
                'session-${event?.id}-${_controller.selectedSessionId}',
              ),
              initialValue: _controller.selectedSessionId,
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
              onChanged: _controller.selectSession,
            ),
            if (!compact && session != null) ...[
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

  Widget _buildStats(OperatorEvent? event, OperatorSession? session) {
    final isOpen = session != null && _isSessionOpen(session);

    return Row(
      children: [
        Expanded(
          child: _statCard(
            icon: Icons.how_to_reg,
            color: const Color(0xFF059669),
            value: '${_controller.recentAttendances.length}',
            label: 'Check-in sesi',
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _statCard(
            icon: Icons.cloud_upload_outlined,
            color: const Color(0xFFB45309),
            value: '${_controller.pending.length}',
            label: 'Menunggu sync',
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _statCard(
            icon: isOpen ? Icons.lock_open : Icons.lock_outline,
            color: isOpen ? _brand : _slate,
            value: isOpen ? 'Buka' : 'Tutup',
            label: 'Window',
          ),
        ),
      ],
    );
  }

  Widget _statCard({
    required IconData icon,
    required Color color,
    required String value,
    required String label,
  }) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 18, color: color),
            const SizedBox(height: 8),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: Color(0xFF0F172A),
              ),
            ),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: _slate),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildScanAction(OperatorSession? session) {
    final enabled = session != null;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [_brandDark, Color(0xFF6366F1)],
                ),
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Icon(
                Icons.qr_code_scanner,
                color: Colors.white,
                size: 26,
              ),
            ),
            const SizedBox(width: 12),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Scan QR peserta',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  SizedBox(height: 2),
                  Text(
                    'Pratinjau data peserta sebelum check-in.',
                    style: TextStyle(fontSize: 11, height: 1.4, color: _slate),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: enabled ? _openScanner : null,
              style: FilledButton.styleFrom(
                minimumSize: const Size(0, 42),
                padding: const EdgeInsets.symmetric(horizontal: 14),
              ),
              child: const Text('Mulai'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOfflineBanner() {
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
                  _controller.pending.isEmpty
                      ? 'Koneksi terputus. Check-in dapat disimpan di perangkat dan disinkronkan otomatis.'
                      : '${_controller.pending.length} check-in menunggu sinkronisasi otomatis.',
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
            onPressed: _controller.probing
                ? null
                : () => _controller.probeConnection(),
            child: Text(_controller.probing ? 'Memeriksa...' : 'Coba lagi'),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner() {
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
              _controller.error!,
              style: const TextStyle(
                fontSize: 11,
                height: 1.45,
                color: Color(0xFF9F1239),
              ),
            ),
          ),
          TextButton(
            onPressed: () => _controller.loadContext(showSpinner: false),
            child: const Text('Muat ulang'),
          ),
        ],
      ),
    );
  }

  Widget _buildPendingCard() {
    final pending = _controller.pending;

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
                    style: Theme.of(context).textTheme.titleSmall
                        ?.copyWith(fontWeight: FontWeight.w700),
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
                    '${pending.length}',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFFB45309),
                    ),
                  ),
                ),
              ],
            ),
            if (_controller.syncing) ...[
              const SizedBox(height: 10),
              const LinearProgressIndicator(minHeight: 3),
            ],
            const SizedBox(height: 8),
            ...pending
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
            if (pending.length > 4)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  '+${pending.length - 4} check-in lainnya',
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
                onPressed: _controller.syncing ? null : _syncNow,
                icon: _controller.syncing
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.sync, size: 18),
                label: Text(
                  _controller.syncing
                      ? 'Menyinkronkan...'
                      : 'Sinkronkan sekarang',
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildRecentPreview(OperatorSession? session) {
    final rows = _controller.recentAttendances.take(4).toList();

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
                    style: Theme.of(context).textTheme.titleSmall
                        ?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                if (_controller.recentAttendances.isNotEmpty)
                  TextButton(
                    onPressed: () => setState(() => _tab = 1),
                    child: const Text('Lihat semua'),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            if (session == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  'Pilih sesi untuk melihat check-in terbaru.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                ),
              )
            else if (rows.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  _controller.offline
                      ? 'Daftar check-in terbaru membutuhkan koneksi.'
                      : 'Belum ada check-in pada sesi ini.',
                  style: const TextStyle(
                    fontSize: 12,
                    color: Color(0xFF94A3B8),
                  ),
                ),
              )
            else
              ...rows.map(_buildAttendanceRow),
          ],
        ),
      ),
    );
  }

  Widget _buildHistorySummary(OperatorSession? session, int count) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: const Color(0xFFECFDF5),
                borderRadius: BorderRadius.circular(14),
              ),
              child: const Icon(
                Icons.fact_check_outlined,
                color: Color(0xFF059669),
                size: 23,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    session?.name ?? 'Belum ada sesi',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  Text(
                    '$count peserta sudah check-in',
                    style: const TextStyle(fontSize: 11, color: _slate),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHistoryList(List<AttendanceRow> rows) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
        child: Column(
          children: [
            for (var index = 0; index < rows.length; index++) ...[
              _buildAttendanceRow(rows[index], expanded: true),
              if (index < rows.length - 1)
                const Divider(height: 1, color: Color(0xFFF1F5F9)),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildAttendanceRow(AttendanceRow row, {bool expanded = false}) {
    final initial = row.participantName.trim().isEmpty
        ? '?'
        : row.participantName.trim()[0].toUpperCase();
    final method = row.method == 'qr' ? 'QR' : 'Manual';

    return Padding(
      padding: EdgeInsets.symmetric(vertical: expanded ? 8 : 6),
      child: Row(
        children: [
          CircleAvatar(
            radius: expanded ? 18 : 15,
            backgroundColor: const Color(0xFFECFDF5),
            child: Text(
              initial,
              style: TextStyle(
                fontSize: expanded ? 13 : 12,
                fontWeight: FontWeight.w700,
                color: const Color(0xFF047857),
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
                  style: TextStyle(
                    fontSize: expanded ? 13 : 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  expanded && row.operatorName != null
                      ? '${row.registrationNumber} · $method · ${row.operatorName}'
                      : '${row.registrationNumber} · $method',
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
          const SizedBox(width: 8),
          Text(
            _formatTime(row.checkedInAt),
            style: const TextStyle(fontSize: 11, color: _slate),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyHistory() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            const Icon(
              Icons.history_toggle_off,
              size: 42,
              color: Color(0xFF94A3B8),
            ),
            const SizedBox(height: 12),
            const Text(
              'Belum ada riwayat check-in',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 4),
            Text(
              _controller.offline
                  ? 'Riwayat membutuhkan koneksi ke server.'
                  : 'Check-in yang tercatat pada sesi ini akan muncul di sini.',
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, height: 1.5, color: _slate),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNoSession() {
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
                style: Theme.of(context).textTheme.bodyMedium
                    ?.copyWith(color: const Color(0xFF92400E), height: 1.5),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorState() {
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
                const Text(
                  'Tidak dapat memuat data',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Text(
                  _controller.error!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: _slate, height: 1.5),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: _controller.loadContext,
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

  Widget _buildNoEventsState() {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              children: [
                const Icon(Icons.event_busy_outlined, size: 42, color: _slate),
                const SizedBox(height: 12),
                const Text(
                  'Belum ada event untuk operator ini',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Pastikan Anda sudah ditugaskan sebagai event staff atau check-in operator.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: _slate, height: 1.5),
                ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: _controller.loadContext,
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

  Widget _infoRow(IconData icon, String text) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 14, color: const Color(0xFF94A3B8)),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(fontSize: 11, height: 1.4, color: _slate),
          ),
        ),
      ],
    );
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
}
