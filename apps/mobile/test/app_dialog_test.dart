import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:event_platform_scanner/app_dialog.dart';

void main() {
  testWidgets('dialog disembunyikan saat app masuk background', (
    WidgetTester tester,
  ) async {
    AppVisibility.install();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () {
                showAppDialog<void>(
                  context: context,
                  builder: (_) =>
                      const AlertDialog(title: Text('Konfirmasi Keluar')),
                );
              },
              child: const Text('Buka Dialog'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Buka Dialog'));
    await tester.pump();
    expect(find.text('Konfirmasi Keluar'), findsOneWidget);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pump();
    expect(find.text('Konfirmasi Keluar'), findsNothing);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(find.text('Konfirmasi Keluar'), findsOneWidget);
  });
}
