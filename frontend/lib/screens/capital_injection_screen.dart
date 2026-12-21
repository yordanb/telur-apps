import 'package:flutter/material.dart';
import '../widgets/responsive.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../providers/capital_injection_provider.dart';
import '../providers/auth_provider.dart';
import '../models/capital_injection.dart';
import '../services/sync_service.dart';
import '../widgets/offline_chip.dart';

/// Pemodalan — catatan modal: siapa pemodal, jumlah & kapan disetor.
///
/// Setiap setoran otomatis dibuatkan kas masuk "Setoran modal" oleh server
/// (ikut saldo Keuangan). Ubah/hapus di sini ikut menyesuaikan kas tersebut.
class CapitalInjectionScreen extends ConsumerStatefulWidget {
  const CapitalInjectionScreen({super.key});

  @override
  ConsumerState<CapitalInjectionScreen> createState() =>
      _CapitalInjectionScreenState();
}

class _CapitalInjectionScreenState
    extends ConsumerState<CapitalInjectionScreen> {
  @override
  Widget build(BuildContext context) {
    final state = ref.watch(capitalInjectionProvider);
    // Pemodalan hanya boleh dicatat/diubah/dihapus oleh admin.
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.isAdmin ?? false));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Pemodalan'),
      ),
      body: state.isLoading && state.injections.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: () => ref
                  .read(capitalInjectionProvider.notifier)
                  .fetchInjections(),
              child: _buildBody(context, state, canEdit),
            ),
      floatingActionButton: canEdit
          ? FloatingActionButton(
              tooltip: 'Catat modal',
              onPressed: () => _showFormDialog(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  Widget _buildBody(
      BuildContext context, CapitalInjectionState state, bool canEdit) {
    if (state.error != null && state.injections.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          const SizedBox(height: 120),
          const Icon(Icons.error_outline, size: 48, color: Colors.red),
          const SizedBox(height: 16),
          Center(child: Text(state.error!)),
          const SizedBox(height: 16),
          Center(
            child: ElevatedButton(
              onPressed: () => ref
                  .read(capitalInjectionProvider.notifier)
                  .fetchInjections(),
              child: const Text('Coba Lagi'),
            ),
          ),
        ],
      );
    }

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: ResponsiveInsets.all(context, 16),
      children: [
        Text(
          canEdit
              ? 'Catat siapa pemodal, jumlah modal disetor, dan kapan disetor. '
                  'Setiap setoran otomatis masuk Kas sebagai pemasukan "Setoran modal".'
              : 'Hanya admin yang dapat mencatat atau mengubah pemodalan. '
                  'Anda tetap bisa melihat daftar setoran, rekap per pemodal, '
                  'dan bukti transfer.',
          style: Theme.of(context)
              .textTheme
              .bodySmall
              ?.copyWith(color: Colors.grey[600]),
        ),
        const SizedBox(height: 12),
        _SummaryCard(items: state.injections),
        const SizedBox(height: 16),
        if (state.injections.isEmpty)
          const Padding(
            padding: EdgeInsets.only(top: 40),
            child: Column(
              children: [
                Icon(Icons.savings_outlined, size: 48, color: Colors.grey),
                SizedBox(height: 16),
                Text('Belum ada catatan pemodalan'),
              ],
            ),
          )
        else
          for (final ci in state.injections) _buildCard(context, ci, canEdit),
      ],
    );
  }

  Widget _buildCard(
      BuildContext context, CapitalInjection ci, bool canEdit) {
    final formatter = NumberFormat('#,###', 'id_ID');
    final linked = ci.cashTransactionId != null;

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
                Expanded(
                  child: Row(
                    children: [
                      const Icon(Icons.savings, size: 20, color: Colors.green),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          ci.pemodal,
                          style: Theme.of(context)
                              .textTheme
                              .titleMedium
                              ?.copyWith(fontWeight: FontWeight.bold),
                        ),
                      ),
                      if (SyncService.isTempId(ci.id)) ...[
                        const SizedBox(width: 8),
                        const OfflineChip(),
                      ],
                    ],
                  ),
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
                        _showFormDialog(context, existing: ci);
                      } else if (value == 'delete') {
                        _showDeleteDialog(context, ci);
                      }
                    },
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(Icons.event, size: 16, color: Colors.grey[600]),
                const SizedBox(width: 4),
                Text(
                  'Disetor ${DateFormat('dd MMMM yyyy').format(ci.date)}',
                  style: Theme.of(context)
                      .textTheme
                      .bodySmall
                      ?.copyWith(color: Colors.grey[700]),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.green.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    '+ Rp ${formatter.format(ci.amount)}',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: Colors.green,
                      fontSize: 16,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.grey.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    linked ? 'Tercatat di Kas' : 'Kas terpisah',
                    style: const TextStyle(
                        fontSize: 12, fontWeight: FontWeight.w500),
                  ),
                ),
              ],
            ),
            if (ci.notes != null && ci.notes!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                'Catatan: ${ci.notes}',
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

  /// Dialog tambah (existing == null) atau edit catatan modal.
  void _showFormDialog(BuildContext context, {CapitalInjection? existing}) {
    final isEdit = existing != null;
    final dateController = TextEditingController(
        text: DateFormat('yyyy-MM-dd').format(existing?.date ?? DateTime.now()));
    final pemodalController =
        TextEditingController(text: existing?.pemodal ?? '');
    final amountController = TextEditingController(
        text: existing == null ? '' : existing.amount.toStringAsFixed(0));
    final notesController = TextEditingController(text: existing?.notes ?? '');
    String? errorText;
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) {
          Future<void> submit() async {
            final pemodal = pemodalController.text.trim();
            if (pemodal.isEmpty) {
              setDialogState(
                  () => errorText = 'Nama pemodal tidak boleh kosong');
              return;
            }
            final amount = double.tryParse(amountController.text);
            if (amount == null || amount <= 0) {
              setDialogState(() =>
                  errorText = 'Jumlah modal harus berupa angka lebih dari 0');
              return;
            }
            setDialogState(() {
              errorText = null;
              isSaving = true;
            });

            final ci = CapitalInjection(
              id: existing?.id ?? 0,
              userId: existing?.userId ?? 0,
              date: DateTime.parse(dateController.text),
              pemodal: pemodal,
              amount: amount,
              notes: notesController.text.trim().isEmpty
                  ? null
                  : notesController.text.trim(),
              cashTransactionId: existing?.cashTransactionId,
              createdAt: existing?.createdAt ?? DateTime.now(),
            );

            final notifier = ref.read(capitalInjectionProvider.notifier);
            if (isEdit) {
              final success = await notifier.updateInjection(existing.id, ci);
              if (dialogContext.mounted) {
                if (success) {
                  Navigator.pop(dialogContext);
                  final offline = SyncService.isTempId(existing.id);
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(offline
                          ? 'Perubahan disimpan offline'
                          : 'Catatan modal diperbarui (kas terkait ikut disesuaikan)'),
                      backgroundColor: offline ? Colors.orange : Colors.green,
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
              return;
            }

            final result = await notifier.createInjection(ci);
            if (dialogContext.mounted) {
              if (result != SaveResult.failed) {
                Navigator.pop(dialogContext);
                final (message, color) = result == SaveResult.synced
                    ? (
                        'Setoran modal dicatat — otomatis masuk Kas',
                        Colors.green
                      )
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
            title: Text(isEdit ? 'Edit Catatan Modal' : 'Catat Modal'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: pemodalController,
                    decoration: const InputDecoration(
                      labelText: 'Nama pemodal',
                      hintText: 'cth: Pak Budi',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: dateController,
                    decoration: const InputDecoration(
                        labelText: 'Kapan disetor (YYYY-MM-DD)'),
                    readOnly: true,
                    onTap: () async {
                      final date = await showDatePicker(
                        context: dialogContext,
                        initialDate: existing?.date ?? DateTime.now(),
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
                  TextField(
                    controller: amountController,
                    decoration: const InputDecoration(
                      labelText: 'Jumlah modal disetor (Rp)',
                      hintText: 'cth: 5000000',
                    ),
                    keyboardType: TextInputType.number,
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: notesController,
                    decoration: const InputDecoration(
                      labelText: 'Catatan (opsional)',
                      hintText: 'cth: setoran awal, transfer BCA',
                    ),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.blueGrey.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Text(
                      'Otomatis membuat Kas masuk kategori "Setoran modal" '
                      'sebesar jumlah di atas.',
                      style: TextStyle(fontSize: 12),
                    ),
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
                        style:
                            TextStyle(color: Colors.red[800], fontSize: 13),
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

  void _showDeleteDialog(BuildContext context, CapitalInjection ci) {
    final formatter = NumberFormat('#,###', 'id_ID');
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus Catatan Modal'),
        content: Text(
            'Hapus setoran ${ci.pemodal} (Rp ${formatter.format(ci.amount)})?\n'
            'Kas masuk "Setoran modal" yang tertaut ikut terhapus.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () async {
              final success = await ref
                  .read(capitalInjectionProvider.notifier)
                  .deleteInjection(ci.id);
              if (dialogContext.mounted) {
                Navigator.pop(dialogContext);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(success
                        ? 'Catatan modal dihapus'
                        : 'Gagal menghapus catatan modal'),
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

/// Ringkasan total modal disetor + rekap per pemodal.
class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.items});

  final List<CapitalInjection> items;

  @override
  Widget build(BuildContext context) {
    final formatter = NumberFormat('#,###', 'id_ID');
    final total = items.fold<double>(0, (sum, e) => sum + e.amount);
    final totals = <String, double>{};
    final counts = <String, int>{};
    for (final e in items) {
      totals[e.pemodal] = (totals[e.pemodal] ?? 0) + e.amount;
      counts[e.pemodal] = (counts[e.pemodal] ?? 0) + 1;
    }
    final names = totals.keys.toList()
      ..sort((a, b) => totals[b]!.compareTo(totals[a]!));

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Total Modal Disetor',
                style: TextStyle(color: Colors.grey, fontSize: 12)),
            const SizedBox(height: 4),
            Text(
              'Rp ${formatter.format(total)}',
              style: const TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.bold,
                color: Colors.green,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              '${items.length} setoran · ${names.length} pemodal',
              style: TextStyle(color: Colors.grey[600], fontSize: 12),
            ),
            if (names.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 8),
              const Text('Rekap per pemodal',
                  style: TextStyle(fontWeight: FontWeight.w600)),
              for (final name in names)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '$name (${counts[name]}× setor)',
                          style: const TextStyle(fontSize: 13),
                        ),
                      ),
                      Text(
                        'Rp ${formatter.format(totals[name])}',
                        style: const TextStyle(
                            fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                    ],
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
