import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:event_platform_scanner/api_client.dart';
import 'package:event_platform_scanner/screens/login_screen.dart';

void main() {
  testWidgets('menampilkan form login operator', (WidgetTester tester) async {
    await tester.pumpWidget(MaterialApp(home: LoginScreen(api: ApiClient())));

    expect(find.text('EventPlatform Scanner'), findsOneWidget);
    expect(find.text('Email'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.text('Masuk'), findsOneWidget);
  });
}
