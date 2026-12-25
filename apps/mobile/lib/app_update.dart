import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api_client.dart';
import 'app_dialog.dart';
import 'models.dart';

class ParsedAppVersion {
  const ParsedAppVersion({
    required this.major,
    required this.minor,
    required this.patch,
    this.build,
  });

  final int major;
  final int minor;
  final int patch;
  final int? build;

  static final RegExp _pattern = RegExp(
    r'^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+(\d+))?$',
  );

  static ParsedAppVersion? tryParse(String raw) {
    final match = _pattern.firstMatch(raw.trim());
    if (match == null) return null;

    return ParsedAppVersion(
      major: int.parse(match.group(1)!),
      minor: int.parse(match.group(2)!),
      patch: int.parse(match.group(3)!),
      build: match.group(4) == null ? null : int.parse(match.group(4)!),
    );
  }
}

bool isMobileUpdateAvailable({
  required String currentVersion,
  required String currentBuildNumber,
  required String latestVersion,
  int? latestBuildNumber,
}) {
  final currentBuild = int.tryParse(currentBuildNumber.trim());

  // Pengecekan utama memakai build number (versionCode Android / CFBundleVersion iOS).
  if (latestBuildNumber != null &&
      latestBuildNumber > 0 &&
      currentBuild != null) {
    return latestBuildNumber > currentBuild;
  }

  // Fallback semver untuk konfigurasi lama yang belum memiliki build number.
  final current = ParsedAppVersion.tryParse(currentVersion);
  final latest = ParsedAppVersion.tryParse(latestVersion);
  if (current == null || latest == null) return false;

  if (latest.major != current.major) return latest.major > current.major;
  if (latest.minor != current.minor) return latest.minor > current.minor;
  if (latest.patch != current.patch) return latest.patch > current.patch;
  return false;
}

bool _updateDialogOpen = false;

Future<void> checkForAppUpdate(
  BuildContext context, {
  required ApiClient api,
  bool manual = false,
}) async {
  if (_updateDialogOpen) return;

  try {
    final info = await api.fetchMobileAppUpdate();
    final packageInfo = await PackageInfo.fromPlatform();
    final currentLabel = packageInfo.buildNumber.trim().isEmpty
        ? packageInfo.version
        : '${packageInfo.version} (build ${packageInfo.buildNumber})';

    final available =
        info.enabled &&
        info.downloadUrl.trim().isNotEmpty &&
        isMobileUpdateAvailable(
          currentVersion: packageInfo.version,
          currentBuildNumber: packageInfo.buildNumber,
          latestVersion: info.latestVersion,
          latestBuildNumber: info.latestBuildNumber,
        );

    if (!context.mounted) return;

    if (!available) {
      if (manual) {
        _showUpdateSnack(
          context,
          'Aplikasi sudah versi terbaru ($currentLabel).',
        );
      }
      return;
    }

    _updateDialogOpen = true;
    try {
      await showAppDialog<void>(
        context: context,
        barrierDismissible: !info.required,
        builder: (_) =>
            _AppUpdateDialog(info: info, currentVersionLabel: currentLabel),
      );
    } finally {
      _updateDialogOpen = false;
    }
  } on ApiException catch (error) {
    if (manual && context.mounted) {
      _showUpdateSnack(
        context,
        'Gagal memeriksa update: ${error.message}',
        isError: true,
      );
    }
  } catch (_) {
    if (manual && context.mounted) {
      _showUpdateSnack(
        context,
        'Gagal memeriksa update. Periksa koneksi lalu coba lagi.',
        isError: true,
      );
    }
  }
}

void _showUpdateSnack(
  BuildContext context,
  String message, {
  bool isError = false,
}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  messenger.hideCurrentSnackBar();
  messenger.showSnackBar(
    SnackBar(
      content: Text(message),
      behavior: SnackBarBehavior.floating,
      backgroundColor: isError ? const Color(0xFFBE123C) : null,
    ),
  );
}

class _AppUpdateDialog extends StatefulWidget {
  const _AppUpdateDialog({
    required this.info,
    required this.currentVersionLabel,
  });

  final MobileAppUpdateInfo info;
  final String currentVersionLabel;

  @override
  State<_AppUpdateDialog> createState() => _AppUpdateDialogState();
}

class _AppUpdateDialogState extends State<_AppUpdateDialog> {
  bool _opening = false;
  String? _error;

  Future<void> _openDownloadUrl() async {
    setState(() {
      _opening = true;
      _error = null;
    });
    try {
      final opened = await launchUrl(
        Uri.parse(widget.info.downloadUrl),
        mode: LaunchMode.externalApplication,
      );
      if (!mounted) return;
      if (!opened) {
        setState(() => _error = 'Tidak dapat membuka tautan update.');
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Tidak dapat membuka tautan update.');
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final info = widget.info;
    final isRequired = info.required;
    final content = AlertDialog(
      title: Row(
        children: [
          Icon(
            isRequired
                ? Icons.system_update_alt_rounded
                : Icons.new_releases_outlined,
            color: const Color(0xFF1769FF),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              isRequired ? 'Update Wajib' : 'Update Tersedia',
              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
            ),
          ),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Versi terbaru ${info.latestVersion}'
              '${info.latestBuildNumber != null ? ' (build ${info.latestBuildNumber})' : ''} tersedia. '
              'Versi terpasang Anda ${widget.currentVersionLabel}.',
              style: const TextStyle(fontSize: 14, height: 1.45),
            ),
            const SizedBox(height: 10),
            Text(
              isRequired
                  ? 'Anda wajib memperbarui aplikasi untuk melanjutkan.'
                  : 'Anda dapat memperbarui sekarang atau menundanya.',
              style: TextStyle(
                fontSize: 13,
                height: 1.45,
                color: isRequired
                    ? const Color(0xFFB45309)
                    : const Color(0xFF64748B),
                fontWeight: isRequired ? FontWeight.w600 : FontWeight.w400,
              ),
            ),
            if (info.releaseNotes.trim().isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Catatan rilis',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: Color(0xFF64748B),
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      info.releaseNotes.trim(),
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.45,
                        color: Color(0xFF334155),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(
                _error!,
                style: const TextStyle(color: Color(0xFFBE123C), fontSize: 12),
              ),
            ],
          ],
        ),
      ),
      actions: [
        if (!isRequired)
          TextButton(
            onPressed: _opening ? null : () => Navigator.of(context).pop(),
            child: const Text('Nanti'),
          ),
        FilledButton.icon(
          onPressed: _opening ? null : _openDownloadUrl,
          icon: _opening
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: Colors.white,
                  ),
                )
              : const Icon(Icons.download_outlined, size: 18),
          label: Text(_opening ? 'Membuka...' : 'Update Sekarang'),
        ),
      ],
    );

    return isRequired ? PopScope(canPop: false, child: content) : content;
  }
}

class AppUpdateGate extends StatefulWidget {
  const AppUpdateGate({super.key, required this.api, required this.child});

  final ApiClient api;
  final Widget child;

  @override
  State<AppUpdateGate> createState() => _AppUpdateGateState();
}

class _AppUpdateGateState extends State<AppUpdateGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(checkForAppUpdate(context, api: widget.api));
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
