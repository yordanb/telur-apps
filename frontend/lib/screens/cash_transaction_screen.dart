import 'package:flutter/material.dart';
import '../widgets/responsive.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../providers/cash_transaction_provider.dart';
import '../providers/auth_provider.dart';
import '../models/cash_transaction.dart';
import '../services/sync_service.dart';
import '../widgets/offline_chip.dart';

class CashTransactionScreen extends ConsumerStatefulWidget {
  const CashTransactionScreen({super.key});

  @override
  ConsumerState<CashTransactionScreen> createState() =>
      _CashTransactionScreenState();
}

class _CashTransactionScreenState
    extends ConsumerState<CashTransactionScreen> {
  String _filter = 'semua'; // semua | masuk | keluar

  static const List<String> incomeCategories = [
    'Penjualan ayam afkir',
    'Setoran modal',
    'Lain-lain',
  ];

  // Pengeluaran di luar Biaya dicatat manual lewat deskripsi.
  static const List<String> expenseCategories = [
    'Lain-lain',
  ];

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(cashTransactionProvider);
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.canEdit ?? true));

    final visible = state.transactions
        .where((t) => _filter == 'semua' || t.direction == _filter)
        .toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Transaksi Kas'),
      ),
      body: Column(
        children: [
          if (ref.watch(authProvider.select(
                  (s) => s.user?.role == 'pegawai')) ??
              false)
            Container(
              width: double.infinity,
              margin: ResponsiveInsets.only(
                  context, left: 16, top: 12, right: 16),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.amber.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Text(
                'Menampilkan catatan kas milik Anda saja. Catatan kas yang '
                'dibuat admin/user lain dan saldo perusahaan (lihat di menu '
                'Keuangan) tidak tampil di sini.',
                style: TextStyle(fontSize: 12, color: Colors.brown),
              ),
            ),
          Padding(
            padding: ResponsiveInsets.only(context, left: 16, top: 12, right: 16),
            child: Row(
              children: [
                _FilterChip(
                  label: 'Semua',
                  selected: _filter == 'semua',
                  onTap: () => setState(() => _filter = 'semua'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Masuk',
                  selected: _filter == 'masuk',
                  onTap: () => setState(() => _filter = 'masuk'),
                ),
                const SizedBox(width: 8),
                _FilterChip(
                  label: 'Keluar',
                  selected: _filter == 'keluar',
                  onTap: () => setState(() => _filter = 'keluar'),
                ),
              ],
            ),
          ),
          Expanded(child: _buildBody(context, visible)),
        ],
      ),
      floatingActionButton: canEdit
          ? FloatingActionButton(
              onPressed: () => _showAddDialog(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  Widget _buildBody(BuildContext context, List<CashTransaction> items) {
    final state = ref.watch(cashTransactionProvider);

    if (state.isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.error != null && state.transactions.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 48, color: Colors.red),
            const SizedBox(height: 16),
            Text(state.error!),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () => ref
                  .read(cashTransactionProvider.notifier)
                  .fetchTransactions(),
              child: const Text('Coba Lagi'),
            ),
          ],
        ),
      );
    }

    if (items.isEmpty) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.account_balance_wallet_outlined,
                size: 48, color: Colors.grey),
            SizedBox(height: 16),
            Text('Belum ada transaksi kas'),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () =>
          ref.read(cashTransactionProvider.notifier).fetchTransactions(),
      child: ListView.builder(
        padding: ResponsiveInsets.all(context, 16),
        itemCount: items.length,
        itemBuilder: (context, index) {
          return _buildTxCard(context, items[index]);
        },
      ),
    );
  }

  Widget _buildTxCard(BuildContext context, CashTransaction tx) {
    final formatter = NumberFormat('#,###', 'id_ID');
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.canEdit ?? true));
    final income = tx.isIncome;
    final color = income ? Colors.green : Colors.red;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Icon(
                      income ? Icons.arrow_downward : Icons.arrow_upward,
                      size: 18,
                      color: color,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      DateFormat('dd MMMM yyyy').format(tx.date),
                      style:
                          Theme.of(context).textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                    ),
                    if (SyncService.isTempId(tx.id)) ...[
                      const SizedBox(width: 8),
                      const OfflineChip(),
                    ],
                  ],
                ),
                if (canEdit)
                  PopupMenuButton(
                    itemBuilder: (context) => [
                      const PopupMenuItem(
                        value: 'edit',
                        child: Row(
                          children: [
                            Icon(Icons.edit),
                            SizedBox(width: 8),
                            Text('Edit'),
                          ],
                        ),
                      ),
                      const PopupMenuItem(
                        value: 'delete',
                        child: Row(
                          children: [
                            Icon(Icons.delete, color: Colors.red),
                            SizedBox(width: 8),
                            Text('Hapus',
                                style: TextStyle(color: Colors.red)),
                          ],
                        ),
                      ),
                    ],
                    onSelected: (value) {
                      if (value == 'edit') {
                        _showEditDialog(context, tx);
                      } else if (value == 'delete') {
                        _showDeleteDialog(context, tx);
                      }
                    },
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              tx.description,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.grey.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    tx.category,
                    style: const TextStyle(fontWeight: FontWeight.w500),
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: color.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    '${income ? '+' : '−'} Rp ${formatter.format(tx.amount)}',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: color,
                      fontSize: 16,
                    ),
                  ),
                ),
              ],
            ),
            if (tx.notes != null && tx.notes!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                'Catatan: ${tx.notes}',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      fontStyle: FontStyle.italic,
                    ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  void _showAddDialog(BuildContext context) {
    final dateController = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    String direction = 'masuk';
    String? category;
    final descriptionController = TextEditingController();
    final amountController = TextEditingController();
    final notesController = TextEditingController();
    String? errorText;
    bool isSaving = false;

    List<String> categoriesFor(String dir) =>
        dir == 'masuk' ? incomeCategories : expenseCategories;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) {
          category ??= categoriesFor(direction).first;

          Future<void> submit() async {
            final amount = double.tryParse(amountController.text);
            if (descriptionController.text.trim().isEmpty) {
              setDialogState(
                  () => errorText = 'Deskripsi tidak boleh kosong');
              return;
            }
            if (amount == null || amount <= 0) {
              setDialogState(() =>
                  errorText = 'Nominal harus berupa angka lebih dari 0');
              return;
            }
            setDialogState(() {
              errorText = null;
              isSaving = true;
            });

            final tx = CashTransaction(
              id: 0,
              userId: 0,
              date: DateTime.parse(dateController.text),
              direction: direction,
              category: category!,
              description: descriptionController.text.trim(),
              amount: amount,
              notes: notesController.text.isEmpty
                  ? null
                  : notesController.text,
              createdAt: DateTime.now(),
            );

            final result = await ref
                .read(cashTransactionProvider.notifier)
                .createTransaction(tx);

            if (dialogContext.mounted) {
              if (result != SaveResult.failed) {
                Navigator.pop(dialogContext);
                final (message, color) = result == SaveResult.synced
                    ? ('Transaksi berhasil ditambahkan', Colors.green)
                    : (
                        'Disimpan offline — otomatis dikirim saat online',
                        Colors.orange
                      );
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(message), backgroundColor: color),
                );
              } else {
                setDialogState(() {
                  errorText =
                      'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
                  isSaving = false;
                });
              }
            }
          }

          return AlertDialog(
            title: const Text('Tambah Transaksi Kas'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'masuk',
                        label: Text('Masuk'),
                        icon: Icon(Icons.arrow_downward),
                      ),
                      ButtonSegment(
                        value: 'keluar',
                        label: Text('Keluar'),
                        icon: Icon(Icons.arrow_upward),
                      ),
                    ],
                    selected: {direction},
                    onSelectionChanged: (set) {
                      setDialogState(() {
                        direction = set.first;
                        category = categoriesFor(direction).first;
                      });
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: dateController,
                    decoration: const InputDecoration(
                        labelText: 'Tanggal (YYYY-MM-DD)'),
                    readOnly: true,
                    onTap: () async {
                      final date = await showDatePicker(
                        context: dialogContext,
                        initialDate: DateTime.now(),
                        firstDate: DateTime(2020),
                        lastDate: DateTime.now(),
                      );
                      if (date != null) {
                        dateController.text =
                            DateFormat('yyyy-MM-dd').format(date);
                      }
                    },
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    value: category,
                    decoration:
                        const InputDecoration(labelText: 'Kategori'),
                    items: categoriesFor(direction)
                        .map((c) =>
                            DropdownMenuItem(value: c, child: Text(c)))
                        .toList(),
                    onChanged: (value) {
                      setDialogState(() => category = value);
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: descriptionController,
                    decoration:
                        const InputDecoration(labelText: 'Deskripsi'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: amountController,
                    decoration:
                        const InputDecoration(labelText: 'Nominal (Rp)'),
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: notesController,
                    decoration:
                        const InputDecoration(labelText: 'Catatan'),
                    maxLines: 2,
                  ),
                  if (errorText != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.red[50],
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.red.shade300),
                      ),
                      child: Text(
                        errorText!,
                        style: TextStyle(
                            color: Colors.red[800], fontSize: 13),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed:
                    isSaving ? null : () => Navigator.pop(dialogContext),
                child: const Text('Batal'),
              ),
              ElevatedButton(
                onPressed: isSaving ? null : submit,
                child: isSaving
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Simpan'),
              ),
            ],
          );
        },
      ),
    );
  }

  void _showEditDialog(BuildContext context, CashTransaction tx) {
    final dateController = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(tx.date));
    String direction = tx.direction;
    String? category = tx.category;
    final descriptionController =
        TextEditingController(text: tx.description);
    final amountController =
        TextEditingController(text: tx.amount.toString());
    final notesController = TextEditingController(text: tx.notes ?? '');
    String? errorText;
    bool isSaving = false;

    List<String> categoriesFor(String dir) =>
        dir == 'masuk' ? incomeCategories : expenseCategories;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) {
          if (!categoriesFor(direction).contains(category)) {
            category = categoriesFor(direction).first;
          }

          Future<void> submit() async {
            final amount = double.tryParse(amountController.text);
            if (descriptionController.text.trim().isEmpty) {
              setDialogState(
                  () => errorText = 'Deskripsi tidak boleh kosong');
              return;
            }
            if (amount == null || amount <= 0) {
              setDialogState(() =>
                  errorText = 'Nominal harus berupa angka lebih dari 0');
              return;
            }
            setDialogState(() {
              errorText = null;
              isSaving = true;
            });

            final updated = CashTransaction(
              id: tx.id,
              userId: tx.userId,
              date: DateTime.parse(dateController.text),
              direction: direction,
              category: category!,
              description: descriptionController.text.trim(),
              amount: amount,
              notes: notesController.text.isEmpty
                  ? null
                  : notesController.text,
              createdAt: tx.createdAt,
            );

            final success = await ref
                .read(cashTransactionProvider.notifier)
                .updateTransaction(tx.id, updated);

            if (dialogContext.mounted) {
              if (success) {
                Navigator.pop(dialogContext);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(SyncService.isTempId(tx.id)
                        ? 'Perubahan disimpan offline'
                        : 'Transaksi berhasil diperbarui'),
                    backgroundColor: SyncService.isTempId(tx.id)
                        ? Colors.orange
                        : Colors.green,
                  ),
                );
              } else {
                setDialogState(() {
                  errorText =
                      'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
                  isSaving = false;
                });
              }
            }
          }

          return AlertDialog(
            title: const Text('Edit Transaksi Kas'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'masuk',
                        label: Text('Masuk'),
                        icon: Icon(Icons.arrow_downward),
                      ),
                      ButtonSegment(
                        value: 'keluar',
                        label: Text('Keluar'),
                        icon: Icon(Icons.arrow_upward),
                      ),
                    ],
                    selected: {direction},
                    onSelectionChanged: (set) {
                      setDialogState(() {
                        direction = set.first;
                        category = categoriesFor(direction).first;
                      });
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: dateController,
                    decoration: const InputDecoration(
                        labelText: 'Tanggal (YYYY-MM-DD)'),
                    readOnly: true,
                    onTap: () async {
                      final date = await showDatePicker(
                        context: dialogContext,
                        initialDate: tx.date,
                        firstDate: DateTime(2020),
                        lastDate: DateTime.now(),
                      );
                      if (date != null) {
                        dateController.text =
                            DateFormat('yyyy-MM-dd').format(date);
                      }
                    },
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    value: category,
                    decoration:
                        const InputDecoration(labelText: 'Kategori'),
                    items: categoriesFor(direction)
                        .map((c) =>
                            DropdownMenuItem(value: c, child: Text(c)))
                        .toList(),
                    onChanged: (value) {
                      setDialogState(() => category = value);
                    },
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: descriptionController,
                    decoration:
                        const InputDecoration(labelText: 'Deskripsi'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: amountController,
                    decoration:
                        const InputDecoration(labelText: 'Nominal (Rp)'),
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: notesController,
                    decoration:
                        const InputDecoration(labelText: 'Catatan'),
                    maxLines: 2,
                  ),
                  if (errorText != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.red[50],
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.red.shade300),
                      ),
                      child: Text(
                        errorText!,
                        style: TextStyle(
                            color: Colors.red[800], fontSize: 13),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed:
                    isSaving ? null : () => Navigator.pop(dialogContext),
                child: const Text('Batal'),
              ),
              ElevatedButton(
                onPressed: isSaving ? null : submit,
                child: isSaving
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Simpan'),
              ),
            ],
          );
        },
      ),
    );
  }

  void _showDeleteDialog(BuildContext context, CashTransaction tx) {
    final formatter = NumberFormat('#,###', 'id_ID');
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus Transaksi'),
        content: Text(
            'Hapus "${tx.description}" (Rp ${formatter.format(tx.amount)})?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () async {
              final success = await ref
                  .read(cashTransactionProvider.notifier)
                  .deleteTransaction(tx.id);
              if (dialogContext.mounted) {
                Navigator.pop(dialogContext);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(success
                        ? 'Transaksi berhasil dihapus'
                        : 'Gagal menghapus transaksi'),
                    backgroundColor: success ? Colors.green : Colors.red,
                  ),
                );
              }
            },
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => onTap(),
    );
  }
}
