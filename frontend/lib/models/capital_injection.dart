/// Catatan pemodalan: siapa pemodal, berapa modal disetor, kapan disetor.
///
/// Setiap setoran otomatis dibuatkan kas masuk "Setoran modal" oleh server;
/// [cashTransactionId] menunjuk kas tersebut (null bila kasnya sudah dihapus
/// terpisah dari menu Transaksi Kas).
class CapitalInjection {
  final int id;
  final int userId;
  final DateTime date;
  final String pemodal;
  final double amount;
  final String? notes;
  final int? cashTransactionId;
  final DateTime createdAt;
  final DateTime? updatedAt;

  CapitalInjection({
    required this.id,
    required this.userId,
    required this.date,
    required this.pemodal,
    required this.amount,
    this.notes,
    this.cashTransactionId,
    required this.createdAt,
    this.updatedAt,
  });

  factory CapitalInjection.fromJson(Map<String, dynamic> json) {
    return CapitalInjection(
      id: json['id'],
      userId: json['user_id'] ?? 0,
      date: DateTime.parse(json['date']),
      pemodal: json['pemodal'] as String,
      amount: (json['amount'] as num).toDouble(),
      notes: json['notes'],
      cashTransactionId: json['cash_transaction_id'] as int?,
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
      'pemodal': pemodal,
      'amount': amount,
      'notes': notes,
    };
  }

  /// Bentuk lengkap untuk cache lokal (offline).
  Map<String, dynamic> toCacheJson() {
    return {
      ...toJson(),
      'id': id,
      'user_id': userId,
      'cash_transaction_id': cashTransactionId,
      'created_at': createdAt.toIso8601String(),
      'updated_at': updatedAt?.toIso8601String(),
    };
  }
}
