import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:package_info_plus/package_info_plus.dart';

import 'package:event_platform_scanner/api_client.dart';
import 'package:event_platform_scanner/models.dart';
import 'package:event_platform_scanner/screens/login_screen.dart';
import 'package:event_platform_scanner/screens/profile_screen.dart';

class _ProfileApi extends ApiClient {
  _ProfileApi(this.user);

  final AuthUser user;

  @override
  Future<AuthUser?> me() async => user;

  @override
  Future<List<PasskeyInfo>> fetchPasskeys() async => const [];
}

void main() {
  setUpAll(() {
    PackageInfo.setMockInitialValues(
      appName: 'Event 123',
      packageName: 'id.eventplatform.event_platform_scanner',
      version: '1.0.2',
      buildNumber: '3',
      buildSignature: '',
    );
  });

  testWidgets('menampilkan form login operator', (WidgetTester tester) async {
    await tester.pumpWidget(MaterialApp(home: LoginScreen(api: ApiClient())));

    expect(find.text('Email'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Masuk'), findsOneWidget);
    expect(find.text('Masuk dengan Passkey'), findsOneWidget);
    expect(find.text('Pengaturan server'), findsNothing);
  });

  testWidgets('menampilkan halaman akun dengan profil, passkey, dan password', (
    WidgetTester tester,
  ) async {
    const user = AuthUser(
      id: 'user-1',
      name: 'Operator Contoh',
      email: 'operator@example.com',
      status: 'approved',
      isSuperAdmin: false,
      emailVerified: true,
      phone: '08123456789',
      phoneVerified: true,
    );

    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(api: _ProfileApi(user), user: user),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Detail Profil'), findsOneWidget);
    expect(find.text('Setting PassKey'), findsOneWidget);
    expect(find.text('Setting Password'), findsOneWidget);
    expect(find.text('Operator Contoh'), findsOneWidget);
    expect(find.text('operator@example.com'), findsOneWidget);

    await tester.drag(find.byType(ListView), const Offset(0, -2500));
    await tester.pumpAndSettle();
    expect(find.textContaining('Versi'), findsOneWidget);
  });
}
