import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:event_platform_scanner/api_client.dart';
import 'package:event_platform_scanner/models.dart';
import 'package:event_platform_scanner/offline_store.dart';
import 'package:event_platform_scanner/operator_controller.dart';

class _FakeApiClient extends ApiClient {
  _FakeApiClient({required this.events});

  final List<OperatorEvent> events;
  List<AttendanceRow> recent = const [];

  @override
  Future<List<OperatorEvent>> fetchOperatorContext() async => events;

  @override
  Future<List<AttendanceRow>> fetchSessionAttendances({
    required String eventId,
    required String sessionId,
  }) async {
    return recent;
  }

  @override
  Future<AttendancePreview> previewAttendance({
    required String sessionId,
    required String qrToken,
  }) async {
    return AttendancePreview(
      status: 'ready',
      registrationId: 'registration-1',
      participantName: 'Peserta Contoh',
      registrationNumber: 'REG-001',
      participantEmail: 'peserta@example.com',
      sessionId: sessionId,
      sessionName: 'Sesi Pembukaan',
    );
  }

  @override
  Future<AttendanceResult> verifyAttendance({
    required String sessionId,
    required String qrToken,
  }) async {
    final result = AttendanceResult(
      participantName: 'Peserta Contoh',
      registrationNumber: 'REG-001',
      sessionName: 'Sesi Pembukaan',
      checkedInAt: '2026-12-12T01:05:00.000Z',
    );
    recent = [
      AttendanceRow(
        id: 'attendance-1',
        participantName: result.participantName,
        registrationNumber: result.registrationNumber,
        checkedInAt: result.checkedInAt,
        method: 'qr',
      ),
    ];
    return result;
  }
}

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

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('memuat konteks, pratinjau, lalu check-in peserta', () async {
    final api = _FakeApiClient(events: [_event()]);
    final controller = OperatorController(
      api: api,
      user: const AuthUser(
        id: 'operator-1',
        name: 'Operator',
        email: 'operator@example.com',
        status: 'approved',
        isSuperAdmin: false,
      ),
      offlineStore: OfflineStore(),
    );

    await controller.start();

    expect(controller.events, hasLength(1));
    expect(controller.selectedEvent?.id, 'event-1');
    expect(controller.selectedSession?.id, 'session-1');

    final preview = await controller.previewAttendance('token-1');
    expect(preview.status, 'ready');
    expect(preview.participantName, 'Peserta Contoh');
    expect(preview.alreadyCheckedIn, isFalse);
    expect(controller.recentAttendances, isEmpty);

    final result = await controller.checkIn('token-1');
    expect(result.participantName, 'Peserta Contoh');
    expect(controller.recentAttendances, hasLength(1));
    expect(controller.recentAttendances.first.registrationNumber, 'REG-001');

    controller.dispose();
  });
}
