import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:event_platform_scanner/models.dart';
import 'package:event_platform_scanner/offline_store.dart';

OperatorEvent _event() {
  return const OperatorEvent(
    id: 'event-1',
    name: 'Konferensi Tahunan',
    slug: 'konferensi-tahunan',
    status: 'published',
    timezone: 'Asia/Jakarta',
    sessions: [
      OperatorSession(
        id: 'session-1',
        name: 'Sesi Pembukaan',
        startsAt: '2026-12-12T01:00:00.000Z',
        endsAt: '2026-12-12T03:00:00.000Z',
        status: 'scheduled',
        checkinOpensAt: '2026-12-12T00:30:00.000Z',
        checkinClosesAt: '2026-12-12T02:00:00.000Z',
      ),
    ],
  );
}

PendingCheckin _pending(String id, {String token = 'token-1'}) {
  return PendingCheckin(
    id: id,
    operatorId: 'operator-1',
    eventId: 'event-1',
    eventName: 'Konferensi Tahunan',
    sessionId: 'session-1',
    sessionName: 'Sesi Pembukaan',
    qrToken: token,
    queuedAt: '2026-12-12T01:05:00.000Z',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('menyimpan dan memuat cache konteks operator', () async {
    final store = OfflineStore();

    expect(await store.loadContext('operator-1'), isEmpty);

    await store.saveContext('operator-1', [_event()]);

    final loaded = await store.loadContext('operator-1');
    expect(loaded, hasLength(1));
    expect(loaded.first.id, 'event-1');
    expect(loaded.first.sessions.first.id, 'session-1');
    expect(loaded.first.sessions.first.checkinOpensAt, isNotNull);

    expect(await store.loadContext('operator-2'), isEmpty);
  });

  test(
    'antrean offline menyimpan, deduplikasi, dan menghapus check-in',
    () async {
      final store = OfflineStore();

      await store.enqueue(_pending('a'));
      await store.enqueue(_pending('b'));
      await store.enqueue(_pending('c', token: 'token-2'));

      final queued = await store.loadQueue('operator-1');
      expect(queued, hasLength(2));
      expect(queued.map((item) => item.qrToken), ['token-1', 'token-2']);

      // Token yang sama pada sesi yang sama tidak digandakan.
      await store.enqueue(_pending('d'));
      final deduped = await store.loadQueue('operator-1');
      expect(deduped, hasLength(2));
      expect(deduped.map((item) => item.id), ['c', 'd']);

      await store.remove('d');
      final remaining = await store.loadQueue('operator-1');
      expect(remaining, hasLength(1));
      expect(remaining.single.id, 'c');

      await store.clearQueue('operator-1');
      expect(await store.loadQueue('operator-1'), isEmpty);
    },
  );

  test('antrean offline hanya dibaca untuk operator terkait', () async {
    final store = OfflineStore();

    await store.enqueue(_pending('a'));

    expect(await store.loadQueue('operator-1'), hasLength(1));
    expect(await store.loadQueue('operator-2'), isEmpty);
  });
}
