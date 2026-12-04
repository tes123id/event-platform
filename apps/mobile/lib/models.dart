class AuthUser {
  const AuthUser({
    required this.id,
    required this.name,
    required this.email,
    required this.status,
    required this.isSuperAdmin,
  });

  final String id;
  final String name;
  final String email;
  final String status;
  final bool isSuperAdmin;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      name: json['name'] as String,
      email: json['email'] as String,
      status: json['status'] as String,
      isSuperAdmin: json['isSuperAdmin'] as bool? ?? false,
    );
  }

  bool get isApproved => status == 'approved' || isSuperAdmin;
}

class OperatorSession {
  const OperatorSession({
    required this.id,
    required this.name,
    required this.startsAt,
    required this.endsAt,
    required this.status,
    this.checkinOpensAt,
    this.checkinClosesAt,
  });

  final String id;
  final String name;
  final String startsAt;
  final String endsAt;
  final String status;
  final String? checkinOpensAt;
  final String? checkinClosesAt;

  factory OperatorSession.fromJson(Map<String, dynamic> json) {
    return OperatorSession(
      id: json['id'] as String,
      name: json['name'] as String,
      startsAt: json['startsAt'] as String,
      endsAt: json['endsAt'] as String,
      status: json['status'] as String,
      checkinOpensAt: json['checkinOpensAt'] as String?,
      checkinClosesAt: json['checkinClosesAt'] as String?,
    );
  }
}

class OperatorEvent {
  const OperatorEvent({
    required this.id,
    required this.name,
    required this.slug,
    required this.status,
    required this.timezone,
    required this.sessions,
  });

  final String id;
  final String name;
  final String slug;
  final String status;
  final String timezone;
  final List<OperatorSession> sessions;

  factory OperatorEvent.fromJson(Map<String, dynamic> json) {
    return OperatorEvent(
      id: json['id'] as String,
      name: json['name'] as String,
      slug: json['slug'] as String,
      status: json['status'] as String,
      timezone: json['timezone'] as String,
      sessions: (json['sessions'] as List<dynamic>? ?? [])
          .map((item) => OperatorSession.fromJson(item as Map<String, dynamic>))
          .toList(),
    );
  }
}

class AttendanceResult {
  const AttendanceResult({
    required this.participantName,
    required this.registrationNumber,
    required this.sessionName,
    required this.checkedInAt,
  });

  final String participantName;
  final String registrationNumber;
  final String sessionName;
  final String checkedInAt;

  factory AttendanceResult.fromJson(Map<String, dynamic> json) {
    final participant = json['participant'] as Map<String, dynamic>;
    final session = json['session'] as Map<String, dynamic>;

    return AttendanceResult(
      participantName: participant['name'] as String,
      registrationNumber: participant['registrationNumber'] as String,
      sessionName: session['name'] as String,
      checkedInAt: json['checkedInAt'] as String,
    );
  }
}

class AttendanceRow {
  const AttendanceRow({
    required this.id,
    required this.participantName,
    required this.registrationNumber,
    required this.checkedInAt,
    required this.method,
    this.operatorName,
  });

  final String id;
  final String participantName;
  final String registrationNumber;
  final String checkedInAt;
  final String method;
  final String? operatorName;

  factory AttendanceRow.fromJson(Map<String, dynamic> json) {
    return AttendanceRow(
      id: json['id'] as String,
      participantName: json['participantName'] as String,
      registrationNumber: json['registrationNumber'] as String,
      checkedInAt: json['checkedInAt'] as String,
      method: json['method'] as String,
      operatorName: json['operatorName'] as String?,
    );
  }
}
