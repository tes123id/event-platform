import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'package:event_platform_scanner/api_client.dart';
import 'package:event_platform_scanner/app_update.dart';
import 'package:event_platform_scanner/models.dart';

class _UpdateApi extends ApiClient {
  _UpdateApi(this.info);

  final MobileAppUpdateInfo info;

  @override
  Future<MobileAppUpdateInfo> fetchMobileAppUpdate() async => info;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    PackageInfo.setMockInitialValues(
      appName: 'Event 123',
      packageName: 'id.eventplatform.event_platform_scanner',
      version: '1.0.2',
      buildNumber: '3',
      buildSignature: '',
    );
  });

  group('isMobileUpdateAvailable', () {
    test('membandingkan versi semver dan build number', () {
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.3',
        ),
        isTrue,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.2+4',
        ),
        isTrue,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.2+3',
        ),
        isFalse,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.2',
        ),
        isFalse,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.2+2',
        ),
        isFalse,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: '1.0.10',
        ),
        isTrue,
      );
      expect(
        isMobileUpdateAvailable(
          currentVersion: '1.0.2',
          currentBuildNumber: '3',
          latestVersion: 'invalid',
        ),
        isFalse,
      );
    });
  });

  testWidgets('dialog update opsional menampilkan tombol Nanti', (
    tester,
  ) async {
    final api = _UpdateApi(
      const MobileAppUpdateInfo(
        enabled: true,
        latestVersion: '1.0.3+4',
        downloadUrl: 'https://event.tes123.id/downloads/event-123-1.0.3.apk',
        required: false,
        releaseNotes: 'Perbaikan bug.',
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () =>
                  checkForAppUpdate(context, api: api, manual: true),
              child: const Text('Cek Update'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Cek Update'));
    await tester.pumpAndSettle();

    expect(find.text('Update Tersedia'), findsOneWidget);
    expect(find.text('Nanti'), findsOneWidget);
    expect(find.text('Update Sekarang'), findsOneWidget);
    expect(find.textContaining('Perbaikan bug.'), findsOneWidget);

    await tester.tap(find.text('Nanti'));
    await tester.pumpAndSettle();
    expect(find.text('Update Tersedia'), findsNothing);
  });

  testWidgets('dialog update wajib tidak memiliki tombol Nanti', (
    tester,
  ) async {
    final api = _UpdateApi(
      const MobileAppUpdateInfo(
        enabled: true,
        latestVersion: '1.0.4',
        downloadUrl: 'https://event.tes123.id/downloads/event-123-1.0.4.apk',
        required: true,
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () =>
                  checkForAppUpdate(context, api: api, manual: true),
              child: const Text('Cek Update'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Cek Update'));
    await tester.pumpAndSettle();

    expect(find.text('Update Wajib'), findsOneWidget);
    expect(find.text('Nanti'), findsNothing);
    expect(find.text('Update Sekarang'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Update Wajib'), findsOneWidget);
  });
}
