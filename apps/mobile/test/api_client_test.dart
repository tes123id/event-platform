import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:event_platform_scanner/api_client.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('mengabaikan base URL lama yang tersimpan di perangkat', () async {
    SharedPreferences.setMockInitialValues({
      'event_platform_api_base_url': 'https://event.tes123.id/app/v1',
    });

    final api = ApiClient();
    await api.load();

    expect(api.baseUrl, 'http://localhost:3000/api/v1');
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey('event_platform_api_base_url'), isFalse);
  });
}
