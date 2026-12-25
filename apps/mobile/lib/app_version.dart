import 'package:package_info_plus/package_info_plus.dart';

String? _cachedVersionLabel;
Future<String>? _pendingVersionLabel;

Future<String> loadAppVersionLabel() {
  final cached = _cachedVersionLabel;
  if (cached != null) {
    return Future.value(cached);
  }

  return _pendingVersionLabel ??= _loadAppVersionLabel();
}

Future<String> _loadAppVersionLabel() async {
  try {
    final info = await PackageInfo.fromPlatform();
    final version = info.version.trim();
    final build = info.buildNumber.trim();
    final label = build.isEmpty
        ? 'Versi ${version.isEmpty ? '-' : version}'
        : 'Versi $version+$build';
    _cachedVersionLabel = label;
    return label;
  } catch (_) {
    const fallback = 'Versi 1.0.2+3';
    _cachedVersionLabel = fallback;
    return fallback;
  }
}
