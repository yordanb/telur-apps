import 'package:flutter/material.dart';
import 'dart:io';
import 'package:image_picker/image_picker.dart';
import '../widgets/responsive.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../providers/cost_record_provider.dart';
import '../services/api_service.dart';
import '../services/sync_service.dart';
import '../widgets/offline_chip.dart';
import '../providers/auth_provider.dart';
import '../models/cost_record.dart';

class CostRecordScreen extends ConsumerWidget {
  const CostRecordScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(costRecordProvider);
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.canEdit ?? true));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Pencatatan Biaya'),
      ),
      body: _buildBody(context, ref, state),
      floatingActionButton: canEdit
          ? FloatingActionButton(
              onPressed: () => _showAddDialog(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  Widget _buildBody(BuildContext context, WidgetRef ref, CostRecordState state) {
    if (state.isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.error != null && state.records.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 48, color: Colors.red),
            const SizedBox(height: 16),
            Text(state.error!),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () => ref.read(costRecordProvider.notifier).fetchRecords(),
              child: const Text('Coba Lagi'),
            ),
          ],
        ),
      );
    }

    if (state.records.isEmpty) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.attach_money, size: 48, color: Colors.grey),
            SizedBox(height: 16),
            Text('Belum ada data biaya'),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () => ref.read(costRecordProvider.notifier).fetchRecords(),
      child: ListView.builder(
        padding: ResponsiveInsets.all(context, 16),
        itemCount: state.records.length,
        itemBuilder: (context, index) {
          final record = state.records[index];
          return _buildRecordCard(context, ref, record);
        },
      ),
    );
  }

  Widget _buildRecordCard(BuildContext context, WidgetRef ref, CostRecord record) {
    final formatter = NumberFormat('#,###', 'id_ID');
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.canEdit ?? true));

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
                    Text(
                      DateFormat('dd MMMM yyyy').format(record.date),
                      style: Theme.of(context)
                          .textTheme
                          .titleMedium
                          ?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                    if (SyncService.isTempId(record.id)) ...[
                      const SizedBox(width: 8),
                      const OfflineChip(),
                    ],
                  ],
                ),
                if (canEdit)
                  PopupMenuButton(
                    itemBuilder: (context) => [
                      const PopupMenuItem(
                        value: 'evidence',
                        child: Row(
                          children: [
                            Icon(Icons.receipt_long),
                            SizedBox(width: 8),
                            Text('Unggah/ganti bukti'),
                          ],
                        ),
                      ),
                      if ((record.evidencePath ?? '').isNotEmpty)
                        const PopupMenuItem(
                          value: 'delete_evidence',
                          child: Row(
                            children: [
                              Icon(Icons.hide_image, color: Colors.red),
                              SizedBox(width: 8),
                              Text('Hapus bukti',
                                  style: TextStyle(color: Colors.red)),
                            ],
                          ),
                        ),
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
                            Text('Hapus', style: TextStyle(color: Colors.red)),
                          ],
                        ),
                      ),
                    ],
                    onSelected: (value) {
                      if (value == 'evidence') {
                        _pickEvidence(context, ref, record);
                      } else if (value == 'delete_evidence') {
                        _deleteEvidence(context, ref, record);
                      } else if (value == 'edit') {
                        _showEditDialog(context, ref, record);
                      } else if (value == 'delete') {
                        _showDeleteDialog(context, ref, record);
                      }
                    },
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                _buildCategoryChip(record.category),
                if (record.subcategory != null &&
                    record.subcategory!.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.blue.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Text(
                      record.subcategory!,
                      style: const TextStyle(
                        color: Colors.blue,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(
                    color: Colors.red.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Text(
                    'Rp ${formatter.format(record.amount)}',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: Colors.red,
                      fontSize: 16,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              record.description,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            if (record.category == 'pakan' &&
                record.feedType != null &&
                record.feedType!.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                '${record.feedType} • ${record.quantityKg ?? 0} kg'
                '${record.pricePerKg != null ? ' @ Rp ${formatter.format(record.pricePerKg)}' : ''}',
                style: Theme.of(context)
                    .textTheme
                    .bodySmall
                    ?.copyWith(color: Colors.brown[700]),
              ),
            ],
            if (record.notes != null && record.notes!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                'Catatan: ${record.notes}',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontStyle: FontStyle.italic,
                ),
              ),
            ],
            if ((record.evidencePath ?? '').isNotEmpty &&
                !SyncService.isTempId(record.id)) ...[
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: () => _showEvidenceDialog(context, record),
                  icon: const Icon(Icons.receipt_long, size: 18),
                  label: const Text('Lihat bukti belanja'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// Pilih gambar bukti belanja (kamera/galeri) lalu unggah ke server.
  Future<void> _pickEvidence(
      BuildContext context, WidgetRef ref, CostRecord record) async {
    if (SyncService.isTempId(record.id)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Sinkronkan data dulu sebelum menambah bukti'),
          backgroundColor: Colors.orange,
        ),
      );
      return;
    }
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera),
              title: const Text('Ambil foto (kamera)'),
              onTap: () => Navigator.pop(sheetContext, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library),
              title: const Text('Pilih dari galeri'),
              onTap: () => Navigator.pop(sheetContext, ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source == null || !context.mounted) return;

    final file =
        await ImagePicker().pickImage(source: source, maxWidth: 1280);
    if (file == null || !context.mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
          content: Text('Mengunggah bukti belanja...'),
          duration: Duration(seconds: 20)),
    );
    final path = await ref
        .read(costRecordProvider.notifier)
        .uploadEvidence(record.id, file.path);
    if (context.mounted) {
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(path != null
              ? 'Bukti belanja berhasil disimpan'
              : 'Gagal mengunggah bukti. Periksa koneksi.'),
          backgroundColor: path != null ? Colors.green : Colors.red,
        ),
      );
    }
  }

  /// Pilih gambar bukti belanja (kamera/galeri) — dipakai form tambah/ubah.
  Future<XFile?> _pickReceiptFile(BuildContext context) async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_camera),
              title: const Text('Ambil foto (kamera)'),
              onTap: () => Navigator.pop(sheetContext, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library),
              title: const Text('Pilih dari galeri'),
              onTap: () => Navigator.pop(sheetContext, ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source == null) return null;
    return ImagePicker().pickImage(source: source, maxWidth: 1280);
  }

  /// Bagian "bukti belanja" di form Tambah/Edit Biaya: pilih gambar,
  /// pratinjau gambar baru/tersimpan, ganti, atau hapus bukti.
  Widget _evidencePicker({
    required String? pickedFile,
    required String? existingPath,
    required bool removeExisting,
    required VoidCallback onPick,
    required VoidCallback onClearPicked,
    required VoidCallback onRemoveExisting,
    required VoidCallback onUndoRemove,
  }) {
    final hasExisting = (existingPath ?? '').isNotEmpty;

    if (pickedFile != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Bukti belanja — gambar baru',
              style: TextStyle(fontSize: 12, color: Colors.grey)),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.file(
              File(pickedFile),
              height: 120,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) =>
                  const Text('Pratinjau gambar tidak tersedia'),
            ),
          ),
          Row(
            children: [
              TextButton(
                onPressed: onClearPicked,
                child: const Text('Batal pilih'),
              ),
              TextButton(
                onPressed: onPick,
                child: const Text('Ganti gambar'),
              ),
            ],
          ),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        OutlinedButton.icon(
          onPressed: onPick,
          icon: const Icon(Icons.receipt_long, size: 18),
          label: Text(hasExisting
              ? 'Ganti bukti belanja'
              : 'Pilih foto bukti belanja (opsional)'),
        ),
        if (hasExisting && !removeExisting) ...[
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.network(
              ApiService.photoUrl(existingPath),
              height: 100,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => const Text(
                'Bukti tersimpan (gambar tidak bisa dimuat)',
                style: TextStyle(fontSize: 12, color: Colors.red),
              ),
            ),
          ),
          Row(
            children: [
              const Expanded(
                child: Text('Bukti belanja tersimpan',
                    style: TextStyle(fontSize: 12, color: Colors.grey)),
              ),
              TextButton(
                onPressed: onRemoveExisting,
                child: const Text('Hapus bukti',
                    style: TextStyle(color: Colors.red)),
              ),
            ],
          ),
        ],
        if (hasExisting && removeExisting)
          Row(
            children: [
              const Expanded(
                child: Text('Bukti akan dihapus saat disimpan',
                    style: TextStyle(fontSize: 12, color: Colors.red)),
              ),
              TextButton(
                onPressed: onUndoRemove,
                child: const Text('Urungkan'),
              ),
            ],
          ),
        if (!hasExisting && pickedFile == null)
          const Text(
            'Opsional: lampirkan foto nota/struk/barang yang dibeli.',
            style: TextStyle(fontSize: 12, color: Colors.grey),
          ),
      ],
    );
  }

  Future<void> _deleteEvidence(
      BuildContext context, WidgetRef ref, CostRecord record) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus Bukti Belanja'),
        content: const Text(
            'Hapus gambar bukti belanja? Data biaya tetap tersimpan.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    final success = await ref
        .read(costRecordProvider.notifier)
        .deleteEvidence(record.id);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(success
              ? 'Bukti belanja dihapus'
              : 'Gagal menghapus bukti. Periksa koneksi.'),
          backgroundColor: success ? Colors.green : Colors.red,
        ),
      );
    }
  }

  /// Pop-up gambar bukti belanja (ukuran penuh, bisa di-zoom).
  void _showEvidenceDialog(BuildContext context, CostRecord record) {
    showDialog(
      context: context,
      builder: (dialogContext) => Dialog(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Bukti belanja — ${record.description}',
                      style: const TextStyle(fontWeight: FontWeight.bold),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(dialogContext),
                  ),
                ],
              ),
            ),
            Flexible(
              child: InteractiveViewer(
                minScale: 1,
                maxScale: 4,
                child: Image.network(
                  ApiService.photoUrl(record.evidencePath),
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) => const Padding(
                    padding: EdgeInsets.all(24),
                    child: Text(
                      'Gambar bukti tidak bisa dimuat',
                      style: TextStyle(color: Colors.red),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Widget _buildCategoryChip(String category) {
    Color color;
    IconData icon;

    switch (category.toLowerCase()) {
      case 'pakan':
        color = Colors.brown;
        icon = Icons.grain;
        break;
      case 'obat':
        color = Colors.green;
        icon = Icons.medical_services;
        break;
      case 'operasional':
        color = Colors.blue;
        icon = Icons.handyman;
        break;
      default:
        color = Colors.grey;
        icon = Icons.category;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 16, color: color),
          const SizedBox(width: 4),
          Text(
            CostRecord.categoryLabel(category),
            style: TextStyle(
              color: color,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }

  void _showAddDialog(BuildContext context, WidgetRef ref) {
    final dateController = TextEditingController(text: DateFormat('yyyy-MM-dd').format(DateTime.now()));
    String selectedCategory = 'pakan';
    String? selectedSub;
    final descriptionController = TextEditingController();
    final amountController = TextEditingController();
    final feedTypeController = TextEditingController();
    final qtyController = TextEditingController();
    final priceController = TextEditingController();
    final notesController = TextEditingController();
    String? pickedEvidence;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) => AlertDialog(
          title: const Text('Tambah Biaya'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: dateController,
                  decoration: const InputDecoration(labelText: 'Tanggal (YYYY-MM-DD)'),
                  readOnly: true,
                  onTap: () async {
                    final date = await showDatePicker(
                      context: dialogContext,
                      initialDate: DateTime.now(),
                      firstDate: DateTime(2020),
                      lastDate: DateTime.now(),
                    );
                    if (date != null) {
                      dateController.text = DateFormat('yyyy-MM-dd').format(date);
                    }
                  },
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  value: selectedCategory,
                  decoration: const InputDecoration(labelText: 'Kategori'),
                  items: const [
                    DropdownMenuItem(value: 'pakan', child: Text('Pakan')),
                    DropdownMenuItem(
                        value: 'obat', child: Text('Obat-obatan')),
                    DropdownMenuItem(
                        value: 'operasional', child: Text('Operasional')),
                    DropdownMenuItem(value: 'lainnya', child: Text('Lainnya')),
                  ],
                  onChanged: (value) {
                    setDialogState(() {
                      selectedCategory = value!;
                      if (selectedCategory != 'operasional') {
                        selectedSub = null;
                      }
                    });
                  },
                ),
                if (selectedCategory == 'operasional') ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    value: selectedSub,
                    decoration:
                        const InputDecoration(labelText: 'Subkategori'),
                    items: CostRecord.operationalSubs
                        .map((s) =>
                            DropdownMenuItem(value: s, child: Text(s)))
                        .toList(),
                    onChanged: (value) {
                      setDialogState(() {
                        selectedSub = value;
                      });
                    },
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: descriptionController,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                ),
                const SizedBox(height: 8),
                if (selectedCategory == 'pakan') ...[
                  TextField(
                    controller: feedTypeController,
                    decoration: const InputDecoration(
                      labelText: 'Jenis pakan',
                      hintText: 'cth: Konsentrat',
                    ),
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: qtyController,
                    decoration: const InputDecoration(
                        labelText: 'Jumlah (kg)'),
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: priceController,
                    decoration: const InputDecoration(
                        labelText: 'Harga per kg (Rp)'),
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.red.withOpacity(0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      'Total: Rp ${NumberFormat('#,###', 'id_ID').format((double.tryParse(qtyController.text) ?? 0) * (double.tryParse(priceController.text) ?? 0))}',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.red,
                        fontSize: 16,
                      ),
                    ),
                  ),
                ] else ...[
                  TextField(
                    controller: amountController,
                    decoration:
                        const InputDecoration(labelText: 'Jumlah (Rp)'),
                    keyboardType: TextInputType.number,
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: notesController,
                  decoration: const InputDecoration(labelText: 'Catatan'),
                  maxLines: 2,
                ),
                const SizedBox(height: 8),
                _evidencePicker(
                  pickedFile: pickedEvidence,
                  existingPath: null,
                  removeExisting: false,
                  onPick: () async {
                    final file = await _pickReceiptFile(dialogContext);
                    if (file != null) {
                      setDialogState(() => pickedEvidence = file.path);
                    }
                  },
                  onClearPicked: () => setDialogState(() => pickedEvidence = null),
                  onRemoveExisting: () {},
                  onUndoRemove: () {},
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: () async {
                final record = CostRecord(
                  id: 0,
                  userId: 0,
                  date: DateTime.parse(dateController.text),
                  category: selectedCategory,
                  subcategory: selectedCategory == 'operasional'
                      ? selectedSub
                      : null,
                  description: descriptionController.text,
                  amount: selectedCategory == 'pakan'
                      ? (double.tryParse(qtyController.text) ?? 0) *
                          (double.tryParse(priceController.text) ?? 0)
                      : double.parse(amountController.text),
                  feedType: selectedCategory == 'pakan'
                      ? (feedTypeController.text.trim().isEmpty
                          ? null
                          : feedTypeController.text.trim())
                      : null,
                  quantityKg: selectedCategory == 'pakan'
                      ? double.tryParse(qtyController.text)
                      : null,
                  pricePerKg: selectedCategory == 'pakan'
                      ? double.tryParse(priceController.text)
                      : null,
                  notes: notesController.text.isEmpty ? null : notesController.text,
                  createdAt: DateTime.now(),
                );

                final result = await ref
                    .read(costRecordProvider.notifier)
                    .createRecord(record, evidenceFilePath: pickedEvidence);

                if (dialogContext.mounted) {
                  Navigator.pop(dialogContext);
                  final (message, color) = switch (result) {
                    SaveResult.synced => (
                        pickedEvidence != null
                            ? 'Data + bukti belanja berhasil disimpan'
                            : 'Data berhasil ditambahkan',
                        Colors.green
                      ),
                    SaveResult.syncedAttachmentFailed => (
                        'Data tersimpan, tetapi bukti belanja gagal diunggah. '
                            'Unggah ulang lewat menu kartu → Unggah/ganti bukti.',
                        Colors.orange
                      ),
                    SaveResult.queued => (
                        pickedEvidence != null
                            ? 'Disimpan offline — bukti belanja bisa diunggah '
                                'setelah data tersinkron'
                            : 'Disimpan offline — otomatis dikirim saat online',
                        Colors.orange
                      ),
                    SaveResult.failed => (
                        'Gagal menambahkan data',
                        Colors.red
                      ),
                  };
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(message),
                      backgroundColor: color,
                    ),
                  );
                }
              },
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );
  }

  void _showEditDialog(BuildContext context, WidgetRef ref, CostRecord record) {
    final dateController = TextEditingController(text: DateFormat('yyyy-MM-dd').format(record.date));
    String selectedCategory = record.category;
    String? selectedSub = record.subcategory;
    final descriptionController = TextEditingController(text: record.description);
    final amountController = TextEditingController(text: record.amount.toString());
    final feedTypeController = TextEditingController(text: record.feedType ?? '');
    final qtyController =
        TextEditingController(text: record.quantityKg?.toString() ?? '');
    final priceController =
        TextEditingController(text: record.pricePerKg?.toString() ?? '');
    final notesController = TextEditingController(text: record.notes ?? '');
    String? pickedEvidence;
    bool removeEvidence = false;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialogState) => AlertDialog(
          title: const Text('Edit Biaya'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: dateController,
                  decoration: const InputDecoration(labelText: 'Tanggal (YYYY-MM-DD)'),
                  readOnly: true,
                  onTap: () async {
                    final date = await showDatePicker(
                      context: dialogContext,
                      initialDate: record.date,
                      firstDate: DateTime(2020),
                      lastDate: DateTime.now(),
                    );
                    if (date != null) {
                      dateController.text = DateFormat('yyyy-MM-dd').format(date);
                    }
                  },
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  value: selectedCategory,
                  decoration: const InputDecoration(labelText: 'Kategori'),
                  items: const [
                    DropdownMenuItem(value: 'pakan', child: Text('Pakan')),
                    DropdownMenuItem(
                        value: 'obat', child: Text('Obat-obatan')),
                    DropdownMenuItem(
                        value: 'operasional', child: Text('Operasional')),
                    DropdownMenuItem(value: 'lainnya', child: Text('Lainnya')),
                  ],
                  onChanged: (value) {
                    setDialogState(() {
                      selectedCategory = value!;
                      if (selectedCategory != 'operasional') {
                        selectedSub = null;
                      }
                    });
                  },
                ),
                if (selectedCategory == 'operasional') ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    value: selectedSub,
                    decoration:
                        const InputDecoration(labelText: 'Subkategori'),
                    items: CostRecord.operationalSubs
                        .map((s) =>
                            DropdownMenuItem(value: s, child: Text(s)))
                        .toList(),
                    onChanged: (value) {
                      setDialogState(() {
                        selectedSub = value;
                      });
                    },
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: descriptionController,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                ),
                const SizedBox(height: 8),
                if (selectedCategory == 'pakan') ...[
                  TextField(
                    controller: feedTypeController,
                    decoration: const InputDecoration(
                      labelText: 'Jenis pakan',
                      hintText: 'cth: Konsentrat',
                    ),
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: qtyController,
                    decoration: const InputDecoration(
                        labelText: 'Jumlah (kg)'),
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: priceController,
                    decoration: const InputDecoration(
                        labelText: 'Harga per kg (Rp)'),
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setDialogState(() {}),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.red.withOpacity(0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      'Total: Rp ${NumberFormat('#,###', 'id_ID').format((double.tryParse(qtyController.text) ?? 0) * (double.tryParse(priceController.text) ?? 0))}',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.red,
                        fontSize: 16,
                      ),
                    ),
                  ),
                ] else ...[
                  TextField(
                    controller: amountController,
                    decoration:
                        const InputDecoration(labelText: 'Jumlah (Rp)'),
                    keyboardType: TextInputType.number,
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: notesController,
                  decoration: const InputDecoration(labelText: 'Catatan'),
                  maxLines: 2,
                ),
                const SizedBox(height: 8),
                _evidencePicker(
                  pickedFile: pickedEvidence,
                  existingPath: record.evidencePath,
                  removeExisting: removeEvidence,
                  onPick: () async {
                    final file = await _pickReceiptFile(dialogContext);
                    if (file != null) {
                      setDialogState(() {
                        pickedEvidence = file.path;
                        removeEvidence = false;
                      });
                    }
                  },
                  onClearPicked: () => setDialogState(() => pickedEvidence = null),
                  onRemoveExisting: () =>
                      setDialogState(() => removeEvidence = true),
                  onUndoRemove: () =>
                      setDialogState(() => removeEvidence = false),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: () async {
                final updatedRecord = CostRecord(
                  id: record.id,
                  userId: record.userId,
                  date: DateTime.parse(dateController.text),
                  category: selectedCategory,
                  subcategory: selectedCategory == 'operasional'
                      ? selectedSub
                      : null,
                  description: descriptionController.text,
                  amount: selectedCategory == 'pakan'
                      ? (double.tryParse(qtyController.text) ?? 0) *
                          (double.tryParse(priceController.text) ?? 0)
                      : double.parse(amountController.text),
                  feedType: selectedCategory == 'pakan'
                      ? (feedTypeController.text.trim().isEmpty
                          ? null
                          : feedTypeController.text.trim())
                      : null,
                  quantityKg: selectedCategory == 'pakan'
                      ? double.tryParse(qtyController.text)
                      : null,
                  pricePerKg: selectedCategory == 'pakan'
                      ? double.tryParse(priceController.text)
                      : null,
                  notes: notesController.text.isEmpty ? null : notesController.text,
                  createdAt: record.createdAt,
                );

                final result = await ref
                    .read(costRecordProvider.notifier)
                    .updateRecord(record.id, updatedRecord,
                        evidenceFilePath: pickedEvidence,
                        removeEvidence: removeEvidence &&
                            pickedEvidence == null &&
                            (record.evidencePath ?? '').isNotEmpty);

                if (dialogContext.mounted) {
                  Navigator.pop(dialogContext);
                  final (message, color) = switch (result) {
                    SaveResult.synced => (
                        pickedEvidence != null
                            ? 'Data + bukti belanja berhasil diperbarui'
                            : 'Data berhasil diupdate',
                        Colors.green
                      ),
                    SaveResult.syncedAttachmentFailed => (
                        'Data tersimpan, tetapi bukti belanja gagal diproses. '
                            'Coba lagi lewat menu kartu → Unggah/ganti bukti.',
                        Colors.orange
                      ),
                    SaveResult.queued => (
                        'Data diperbarui di antrean offline',
                        Colors.orange
                      ),
                    SaveResult.failed => ('Gagal mengupdate data', Colors.red),
                  };
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(message),
                      backgroundColor: color,
                    ),
                  );
                }
              },
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );
  }

  void _showDeleteDialog(BuildContext context, WidgetRef ref, CostRecord record) {
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus Data'),
        content: const Text('Apakah Anda yakin ingin menghapus data ini?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            onPressed: () async {
              final success = await ref.read(costRecordProvider.notifier).deleteRecord(record.id);
              if (dialogContext.mounted) {
                Navigator.pop(dialogContext);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(success ? 'Data berhasil dihapus' : 'Gagal menghapus data'),
                    backgroundColor: success ? Colors.green : Colors.red,
                  ),
                );
              }
            },
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Hapus', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }
}
