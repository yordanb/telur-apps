/// Riwayat kesehatan ayam berbasis event: sakit | pengobatan | pulih | mati.
///
/// [chickenId] menautkan ke register ayam (opsional); [chickenCode] dan
/// [chickenName] adalah snapshot dari register (atau label kandang bebas bila
/// tanpa ayam tertentu). Server menyesuaikan status ayam di register mengikuti
/// event sakit/pulih/mati terbaru untuk ayam tersebut.
class ChickenHealth {
  final int id;
  final int userId;
  final int? chickenId;
  final String? chickenCode;
  final String? chickenName;
  final DateTime date;
  final String eventType; // sakit | pengobatan | pulih | mati
  final String? symptoms;
  final String? treatment;
  final String? notes;
  final DateTime createdAt;
  final DateTime? updatedAt;

  ChickenHealth({
    required this.id,
    required this.userId,
    this.chickenId,
    this.chickenCode,
    this.chickenName,
    required this.date,
    required this.eventType,
    this.symptoms,
    this.treatment,
    this.notes,
    required this.createdAt,
    this.updatedAt,
  });

  static const List<String> eventTypes = [
    'sakit',
    'pengobatan',
    'pulih',
    'mati',
  ];

  static String eventLabel(String type) {
    switch (type) {
      case 'sakit':
        return 'Sakit';
      case 'pengobatan':
        return 'Pengobatan';
      case 'pulih':
        return 'Pulih';
      case 'mati':
        return 'Mati';
      default:
        return type;
    }
  }

  /// Status ayam di register setelah event (null = tidak mengubah status).
  static String? statusAfter(String eventType) {
    switch (eventType) {
      case 'sakit':
        return 'sakit';
      case 'pulih':
        return 'aktif';
      case 'mati':
        return 'mati';
      default:
        return null;
    }
  }

  String get chickenLabel {
    final code = (chickenCode ?? '').trim();
    final name = (chickenName ?? '').trim();
    if (code.isNotEmpty && name.isNotEmpty) return '$code • $name';
    if (code.isNotEmpty) return code;
    if (name.isNotEmpty) return name;
    return 'Kandang / umum';
  }

  factory ChickenHealth.fromJson(Map<String, dynamic> json) {
    return ChickenHealth(
      id: json['id'],
      userId: json['user_id'] ?? 0,
      chickenId: json['chicken_id'] as int?,
      chickenCode: json['chicken_code'] as String?,
      chickenName: json['chicken_name'] as String?,
      date: DateTime.parse(json['date']),
      eventType: json['event_type'] as String,
      symptoms: json['symptoms'] as String?,
      treatment: json['treatment'] as String?,
      notes: json['notes'] as String?,
      createdAt: DateTime.parse(json['created_at']),
      updatedAt: json['updated_at'] != null
          ? DateTime.parse(json['updated_at'])
          : null,
    );
  }

  /// Body create/update ke backend (tanpa id & field hasil server).
  Map<String, dynamic> toJson() {
    return {
      'date': date.toIso8601String(),
      'event_type': eventType,
      'chicken_id': chickenId,
      'chicken_name': chickenId == null ? chickenName : null,
      'symptoms': symptoms,
      'treatment': treatment,
      'notes': notes,
    };
  }

  /// Bentuk lengkap untuk cache lokal / antrean offline.
  Map<String, dynamic> toCacheJson() {
    return {
      ...toJson(),
      'id': id,
      'user_id': userId,
      'chicken_code': chickenCode,
      'chicken_name': chickenName,
      'created_at': createdAt.toIso8601String(),
      'updated_at': updatedAt?.toIso8601String(),
    };
  }
}
