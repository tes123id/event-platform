class AuthUser {
  const AuthUser({
    required this.id,
    required this.name,
    required this.email,
    required this.status,
    required this.isSuperAdmin,
    this.phone,
    this.emailVerified = false,
    this.phoneVerified = false,
    this.twoFactorEnabled = false,
    this.createdAt,
  });

  final String id;
  final String name;
  final String email;
  final String status;
  final bool isSuperAdmin;
  final String? phone;
  final bool emailVerified;
  final bool phoneVerified;
  final bool twoFactorEnabled;
  final String? createdAt;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      name: json['name'] as String,
      email: json['email'] as String,
      status: json['status'] as String,
      isSuperAdmin: json['isSuperAdmin'] as bool? ?? false,
      phone: json['phone'] as String?,
      emailVerified: json['emailVerified'] as bool? ?? false,
      phoneVerified: json['phoneVerified'] as bool? ?? false,
      twoFactorEnabled: json['twoFactorEnabled'] as bool? ?? false,
      createdAt: json['createdAt'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'email': email,
    'status': status,
    'isSuperAdmin': isSuperAdmin,
    'phone': phone,
    'emailVerified': emailVerified,
    'phoneVerified': phoneVerified,
    'twoFactorEnabled': twoFactorEnabled,
    'createdAt': createdAt,
  };

  bool get isApproved => status == 'approved' || isSuperAdmin;
}

class PasskeyInfo {
  const PasskeyInfo({
    required this.id,
    required this.name,
    this.deviceType,
    this.backedUp = false,
    this.transports = const [],
    required this.createdAt,
    this.lastUsedAt,
  });

  final String id;
  final String name;
  final String? deviceType;
  final bool backedUp;
  final List<String> transports;
  final String createdAt;
  final String? lastUsedAt;

  factory PasskeyInfo.fromJson(Map<String, dynamic> json) {
    return PasskeyInfo(
      id: json['id'] as String,
      name: json['name'] as String,
      deviceType: json['deviceType'] as String?,
      backedUp: json['backedUp'] as bool? ?? false,
      transports: (json['transports'] as List<dynamic>? ?? [])
          .whereType<String>()
          .toList(),
      createdAt: json['createdAt'] as String,
      lastUsedAt: json['lastUsedAt'] as String?,
    );
  }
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

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'startsAt': startsAt,
    'endsAt': endsAt,
    'status': status,
    'checkinOpensAt': checkinOpensAt,
    'checkinClosesAt': checkinClosesAt,
  };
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

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'slug': slug,
    'status': status,
    'timezone': timezone,
    'sessions': sessions.map((session) => session.toJson()).toList(),
  };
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

class AttendancePreview {
  const AttendancePreview({
    required this.status,
    required this.registrationId,
    required this.participantName,
    required this.registrationNumber,
    required this.sessionId,
    required this.sessionName,
    this.participantEmail,
    this.checkedInAt,
  });

  final String status;
  final String registrationId;
  final String participantName;
  final String registrationNumber;
  final String sessionId;
  final String sessionName;
  final String? participantEmail;
  final String? checkedInAt;

  bool get alreadyCheckedIn => status == 'already_checked_in';

  factory AttendancePreview.fromJson(Map<String, dynamic> json) {
    final participant = json['participant'] as Map<String, dynamic>;
    final session = json['session'] as Map<String, dynamic>;

    return AttendancePreview(
      status: json['status'] as String,
      registrationId: json['registrationId'] as String,
      participantName: participant['name'] as String,
      registrationNumber: participant['registrationNumber'] as String,
      participantEmail: participant['email'] as String?,
      sessionId: session['id'] as String,
      sessionName: session['name'] as String,
      checkedInAt: json['checkedInAt'] as String?,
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

class PendingCheckin {
  const PendingCheckin({
    required this.id,
    required this.operatorId,
    required this.eventId,
    required this.eventName,
    required this.sessionId,
    required this.sessionName,
    required this.qrToken,
    required this.queuedAt,
  });

  final String id;
  final String operatorId;
  final String eventId;
  final String eventName;
  final String sessionId;
  final String sessionName;
  final String qrToken;
  final String queuedAt;

  factory PendingCheckin.fromJson(Map<String, dynamic> json) {
    return PendingCheckin(
      id: json['id'] as String,
      operatorId: json['operatorId'] as String,
      eventId: json['eventId'] as String,
      eventName: json['eventName'] as String,
      sessionId: json['sessionId'] as String,
      sessionName: json['sessionName'] as String,
      qrToken: json['qrToken'] as String,
      queuedAt: json['queuedAt'] as String,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'operatorId': operatorId,
    'eventId': eventId,
    'eventName': eventName,
    'sessionId': sessionId,
    'sessionName': sessionName,
    'qrToken': qrToken,
    'queuedAt': queuedAt,
  };
}
