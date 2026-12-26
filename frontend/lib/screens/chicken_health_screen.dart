import 'package:flutter/material.dart';
import '../widgets/responsive.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../models/chicken.dart';
import '../models/chicken_health.dart';
import '../providers/auth_provider.dart';
import '../providers/chicken_health_provider.dart';
import '../providers/chicken_provider.dart';
import '../services/sync_service.dart';
import '../widgets/offline_chip.dart';

/// Riwayat kesehatan ayam berbasis event (sakit/pengobatan/pulih/mati).
///
/// Daftar disusun dari data terakhir (event terbaru di atas). Event
/// sakit/pulih/mati terbaru untuk seekor ayam otomatis menyesuaikan status
/// ayam di Register (diproses server).
class ChickenHealthScreen extends ConsumerStatefulWidget {
  const ChickenHealthScreen({super.key});

  @override
  ConsumerState<ChickenHealthScreen> createState() =>
      _ChickenHealthScreenState();
}

class _ChickenHealthScreenState extends ConsumerState<ChickenHealthScreen> {
  String _filter = 'semua';
  int _chickenFilter = 0; // 0 = semua ayam
  DateTime? _startDate;
  DateTime? _endDate;

  static const Map<String, Color> _eventColor = {
    'sakit': Colors.red,
    'pengobatan': Colors.blue,
    'pulih': Colors.green,
    'mati': Colors.blueGrey,
  };

  static const Map<String, IconData> _eventIcon = {
    'sakit': Icons.sick,
    'pengobatan': Icons.medication,
    'pulih': Icons.favorite,
    'mati': Icons.bedtime,
  };

  bool get _hasExtraFilter =>
      _chickenFilter != 0 || _startDate != null || _endDate != null;

  bool _inDateRange(ChickenHealth h) {
    final d = h.date.toLocal();
    final day = DateTime(d.year, d.month, d.day);
    if (_startDate != null) {
      final s = DateTime(_startDate!.year, _startDate!.month, _startDate!.day);
      if (day.isBefore(s)) return false;
    }
    if (_endDate != null) {
      final e = DateTime(_endDate!.year, _endDate!.month, _endDate!.day);
      if (day.isAfter(e)) return false;
    }
    return true;
  }

  Future<void> _pickDate({required bool start}) async {
    final now = DateTime.now();
    final initial = (start ? _startDate : _endDate) ?? now;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2020),
      lastDate: DateTime(now.year, now.month, now.day + 1),
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (start) {
        _startDate = picked;
        if (_endDate != null && _endDate!.isBefore(picked)) _endDate = picked;
      } else {
        _endDate = picked;
        if (_startDate != null && _startDate!.isAfter(picked)) {
          _startDate = picked;
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(chickenHealthProvider);
    final chickens = ref.watch(chickenProvider).chickens;
    final canEdit =
        ref.watch(authProvider.select((s) => s.user?.canEdit ?? true));
    // Ayam terfilter bisa saja sudah dihapus dari register → kembali ke semua.
    final activeChickenFilter = _chickenFilter != 0 &&
            chickens.any((c) => c.id == _chickenFilter)
        ? _chickenFilter
        : 0;

    final visible = state.items.where((h) {
      if (_filter != 'semua' && h.eventType != _filter) return false;
      if (activeChickenFilter != 0 && h.chickenId != activeChickenFilter) {
        return false;
      }
      return _inDateRange(h);
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Riwayat Kesehatan Ayam')),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding:
                ResponsiveInsets.only(context, left: 16, top: 12, right: 16),
            child: Row(
              children: [
                _FilterChip(
                    label: 'Semua',
                    selected: _filter == 'semua',
                    onTap: () => setState(() => _filter = 'semua')),
                const SizedBox(width: 8),
                for (final ev in ChickenHealth.eventTypes) ...[
                  _FilterChip(
                    label: ChickenHealth.eventLabel(ev),
                    selected: _filter == ev,
                    onTap: () => setState(() => _filter = ev),
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
          Padding(
            padding: ResponsiveInsets.only(context, left: 16, top: 8, right: 16),
            child: Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<int>(
                    value: activeChickenFilter,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Ayam',
                      isDense: true,
                      border: OutlineInputBorder(),
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                    ),
                    items: [
                      const DropdownMenuItem<int>(
                        value: 0,
                        child: Text('Semua ayam'),
                      ),
                      ...chickens.map((c) => DropdownMenuItem<int>(
                            value: c.id,
                            child: Text(c.displayName,
                                overflow: TextOverflow.ellipsis),
                          )),
                    ],
                    onChanged: (value) =>
                        setState(() => _chickenFilter = value ?? 0),
                  ),
                ),
                const SizedBox(width: 8),
                _DateFilterButton(
                  label: _startDate == null
                      ? 'Dari'
                      : DateFormat('dd/MM/yy').format(_startDate!),
                  active: _startDate != null,
                  onTap: () => _pickDate(start: true),
                ),
                const SizedBox(width: 4),
                _DateFilterButton(
                  label: _endDate == null
                      ? 'Sampai'
                      : DateFormat('dd/MM/yy').format(_endDate!),
                  active: _endDate != null,
                  onTap: () => _pickDate(start: false),
                ),
                if (_hasExtraFilter)
                  IconButton(
                    tooltip: 'Hapus filter ayam & tanggal',
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.filter_alt_off, size: 20),
                    onPressed: () => setState(() {
                      _chickenFilter = 0;
                      _startDate = null;
                      _endDate = null;
                    }),
                  ),
              ],
            ),
          ),
          Expanded(child: _buildBody(context, state, visible, canEdit)),
        ],
      ),
      floatingActionButton: canEdit
          ? FloatingActionButton(
              tooltip: 'Catat event kesehatan',
              onPressed: () => _showFormDialog(context),
              child: const Icon(Icons.add),
            )
          : null,
    );
  }

  Widget _buildBody(BuildContext context, ChickenHealthState state,
      List<ChickenHealth> items, bool canEdit) {
    if (state.isLoading && state.items.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }

    if (state.error != null && state.items.isEmpty) {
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
              onPressed: () =>
                  ref.read(chickenHealthProvider.notifier).fetchHealths(),
              child: const Text('Coba Lagi'),
            ),
          ),
        ],
      );
    }

    return RefreshIndicator(
      onRefresh: () => ref.read(chickenHealthProvider.notifier).fetchHealths(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: ResponsiveInsets.all(context, 16),
        children: [
          Text(
            'Daftar disusun dari data terakhir (event terbaru di atas). Event '
            'sakit/pulih/mati terbaru untuk seekor ayam otomatis menyesuaikan '
            'status ayam di Register.',
            style: Theme.of(context)
                .textTheme
                .bodySmall
                ?.copyWith(color: Colors.grey[600]),
          ),
          if (_hasExtraFilter) ...[
            const SizedBox(height: 4),
            Text(
              'Filter ayam/tanggal aktif — menampilkan ${items.length} dari '
              '${state.items.length} catatan.',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.primary,
                    fontWeight: FontWeight.w600,
                  ),
            ),
          ],
          const SizedBox(height: 12),
          if (items.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 40),
              child: Column(
                children: [
                  const Icon(Icons.health_and_safety_outlined,
                      size: 48, color: Colors.grey),
                  const SizedBox(height: 16),
                  Text(state.items.isEmpty
                      ? 'Belum ada catatan kesehatan'
                      : 'Tidak ada catatan yang cocok dengan filter'),
                ],
              ),
            )
          else
            for (final h in items)
              _buildCard(context, h,
                  canEdit: canEdit,
                  userId: ref.read(authProvider).user?.id,
                  isAdmin: ref.read(authProvider).user?.isAdmin ?? false),
        ],
      ),
    );
  }

  Widget _buildCard(BuildContext context, ChickenHealth h,
      {required bool canEdit, int? userId, required bool isAdmin}) {
    final color = _eventColor[h.eventType] ?? Colors.grey;
    final canDelete = canEdit &&
        (isAdmin || SyncService.isTempId(h.id) || h.userId == userId);

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(_eventIcon[h.eventType] ?? Icons.health_and_safety,
                  color: color, size: 24),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: color.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          ChickenHealth.eventLabel(h.eventType),
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: color,
                          ),
                        ),
                      ),
                      Text(
                        h.chickenLabel,
                        style: Theme.of(context)
                            .textTheme
                            .titleSmall
                            ?.copyWith(fontWeight: FontWeight.bold),
                      ),
                      if (h.chickenId == null)
                        Text(
                          'tanpa ayam tertentu',
                          style: TextStyle(
                              fontSize: 11, color: Colors.grey[500]),
                        ),
                      if (SyncService.isTempId(h.id)) const OfflineChip(),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    DateFormat('dd MMM yyyy HH:mm').format(h.date),
                    style: Theme.of(context)
                        .textTheme
                        .bodySmall
                        ?.copyWith(color: Colors.grey[700]),
                  ),
                  if (h.symptoms != null && h.symptoms!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text('Gejala: ${h.symptoms}'),
                    ),
                  if (h.treatment != null && h.treatment!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text('Tindakan: ${h.treatment}'),
                    ),
                  if (h.notes != null && h.notes!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        h.notes!,
                        style: Theme.of(context)
                            .textTheme
                            .bodySmall
                            ?.copyWith(fontStyle: FontStyle.italic),
                      ),
                    ),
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
                  if (canDelete)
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
                    _showFormDialog(context, existing: h);
                  } else if (value == 'delete') {
                    _showDeleteDialog(context, h);
                  }
                },
              ),
          ],
        ),
      ),
    );
  }

  void _showFormDialog(BuildContext context, {ChickenHealth? existing}) {
    showDialog<void>(
      context: context,
      builder: (_) => _HealthFormDialog(existing: existing),
    );
  }

  void _showDeleteDialog(BuildContext context, ChickenHealth h) {
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Hapus Catatan Kesehatan'),
        content: Text(
            'Hapus catatan ${ChickenHealth.eventLabel(h.eventType)} '
            '${h.chickenLabel} (${DateFormat('dd MMM yyyy').format(h.date)})?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () async {
              final success = await ref
                  .read(chickenHealthProvider.notifier)
                  .deleteHealth(h.id);
              if (dialogContext.mounted) {
                Navigator.pop(dialogContext);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(success
                        ? 'Catatan kesehatan dihapus'
                        : 'Gagal menghapus catatan kesehatan'),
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
  const _FilterChip(
      {required this.label, required this.selected, required this.onTap});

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

class _DateFilterButton extends StatelessWidget {
  const _DateFilterButton({
    required this.label,
    required this.onTap,
    this.active = false,
  });

  final String label;
  final VoidCallback onTap;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    return OutlinedButton(
      onPressed: onTap,
      style: OutlinedButton.styleFrom(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        minimumSize: const Size(0, 40),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        foregroundColor: active ? primary : null,
        side: BorderSide(color: active ? primary : Colors.grey.shade400),
      ),
      child: Text(label, style: const TextStyle(fontSize: 12)),
    );
  }
}

/// Dialog tambah/ubah catatan kesehatan. Daftar ayam dibaca reaktif dari
/// register agar opsi selalu terbaru.
class _HealthFormDialog extends ConsumerStatefulWidget {
  const _HealthFormDialog({this.existing});

  final ChickenHealth? existing;

  @override
  ConsumerState<_HealthFormDialog> createState() => _HealthFormDialogState();
}

class _HealthFormDialogState extends ConsumerState<_HealthFormDialog> {
  late String _eventType;
  late DateTime _date;
  late int _chickenId; // 0 = kandang / umum (tanpa ayam tertentu)
  // Saat mencatat baru: bisa pilih beberapa ayam sekaligus (kosong = kandang/umum).
  final Set<int> _chickenIds = <int>{};
  late final TextEditingController _nameController;
  late final TextEditingController _symptomsController;
  late final TextEditingController _treatmentController;
  late final TextEditingController _notesController;
  late final TextEditingController _dateController;
  String? _errorText;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    final existing = widget.existing;
    _eventType = existing?.eventType ?? 'sakit';
    _date = existing?.date ?? DateTime.now();
    _chickenId = existing?.chickenId ?? 0;
    _nameController = TextEditingController(
      text: existing != null && existing.chickenId == null
          ? ([existing.chickenCode, existing.chickenName]
                  .where((e) => e != null && e.trim().isNotEmpty)
                  .join(' • '))
          : '',
    );
    _symptomsController =
        TextEditingController(text: existing?.symptoms ?? '');
    _treatmentController =
        TextEditingController(text: existing?.treatment ?? '');
    _notesController = TextEditingController(text: existing?.notes ?? '');
    _dateController = TextEditingController(
        text: DateFormat('dd MMM yyyy HH:mm').format(_date));
  }

  @override
  void dispose() {
    _nameController.dispose();
    _symptomsController.dispose();
    _treatmentController.dispose();
    _notesController.dispose();
    _dateController.dispose();
    super.dispose();
  }

  Future<void> _pickDateTime() async {
    final date = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_date),
    );
    if (time == null || !mounted) return;
    setState(() {
      _date = DateTime(
          date.year, date.month, date.day, time.hour, time.minute);
      _dateController.text = DateFormat('dd MMM yyyy HH:mm').format(_date);
    });
  }

  ChickenHealth _buildRecord({
    required List<Chicken> chickens,
    Chicken? selected,
    required ChickenHealth? existing,
  }) {
    final currentChickenId = existing?.chickenId ?? _chickenId;
    final snapshotLabel = [existing?.chickenCode, existing?.chickenName]
        .where((e) => e != null && e.trim().isNotEmpty)
        .join(' • ');
    final typedName = _nameController.text.trim();
    return ChickenHealth(
      id: existing?.id ?? 0,
      userId: existing?.userId ?? 0,
      chickenId: selected?.id,
      chickenCode: selected?.code ??
          (existing != null && existing.chickenId != null
              ? existing.chickenCode
              : null),
      chickenName: selected?.name ??
          (selected == null
              ? (typedName.isNotEmpty
                  ? typedName
                  : (currentChickenId != 0 ? snapshotLabel : null))
              : null),
      date: _date,
      eventType: _eventType,
      symptoms: _symptomsController.text.trim().isEmpty
          ? null
          : _symptomsController.text.trim(),
      treatment: _treatmentController.text.trim().isEmpty
          ? null
          : _treatmentController.text.trim(),
      notes: _notesController.text.trim().isEmpty
          ? null
          : _notesController.text.trim(),
      createdAt: existing?.createdAt ?? DateTime.now(),
    );
  }

  Future<void> _submit(List<Chicken> chickens) async {
    final existing = widget.existing;
    final notifier = ref.read(chickenHealthProvider.notifier);
    final messenger = ScaffoldMessenger.of(context);

    if (existing != null) {
      // Ubah satu catatan (satu ayam).
      Chicken? selected;
      for (final c in chickens) {
        if (c.id == _chickenId) {
          selected = c;
          break;
        }
      }
      setState(() {
        _errorText = null;
        _isSaving = true;
      });
      final record =
          _buildRecord(chickens: chickens, selected: selected, existing: existing);
      final success = await notifier.updateHealth(existing.id, record);
      if (!mounted) return;
      if (success) {
        Navigator.pop(context);
        messenger.showSnackBar(
          SnackBar(
            content: Text(SyncService.isTempId(existing.id)
                ? 'Perubahan disimpan offline'
                : 'Catatan kesehatan diperbarui'),
            backgroundColor:
                SyncService.isTempId(existing.id) ? Colors.orange : Colors.green,
          ),
        );
      } else {
        setState(() {
          _errorText = 'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
          _isSaving = false;
        });
      }
      return;
    }

    // Catat baru: bisa beberapa ayam sekaligus (satu catatan per ayam).
    final selectedList =
        chickens.where((c) => _chickenIds.contains(c.id)).toList();
    if (_chickenIds.isNotEmpty && selectedList.length != _chickenIds.length) {
      setState(() {
        _errorText = 'Ada ayam yang tidak ditemukan di register. Pilih ulang '
            'ayam atau "Kandang / umum".';
      });
      return;
    }
    setState(() {
      _errorText = null;
      _isSaving = true;
    });

    final records = selectedList.isEmpty
        ? [_buildRecord(chickens: chickens, existing: null)]
        : selectedList
            .map((c) =>
                _buildRecord(chickens: chickens, selected: c, existing: null))
            .toList();

    final result = await notifier.createHealthMany(records);
    if (!mounted) return;
    if (result != SaveResult.failed) {
      final count = records.length;
      Navigator.pop(context);
      messenger.showSnackBar(
        SnackBar(
          content: Text(result == SaveResult.synced
              ? (count > 1
                  ? '$count catatan kesehatan dicatat (satu per ayam) — status ayam di Register ikut disesuaikan'
                  : 'Catatan kesehatan dicatat — status ayam di Register ikut disesuaikan')
              : (count > 1
                  ? '$count catatan disimpan offline — otomatis dikirim saat online'
                  : 'Disimpan offline — otomatis dikirim saat online')),
          backgroundColor:
              result == SaveResult.synced ? Colors.green : Colors.orange,
        ),
      );
    } else {
      setState(() {
        _errorText = 'Gagal menyimpan. Periksa koneksi lalu coba lagi.';
        _isSaving = false;
      });
    }
  }

  Widget _statusInfo(Chicken chicken, String? statusAfter) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: (statusAfter == null ? Colors.blue : Colors.orange)
            .withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        statusAfter == null
            ? 'Event pengobatan tidak mengubah status ayam di Register.'
            : 'Status ${chicken.displayName} di Register otomatis menjadi '
                '"${Chicken.statusLabel(statusAfter)}" bila event ini yang '
                'terbaru untuk ayam tersebut.',
        style: const TextStyle(fontSize: 12),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final chickens = ref.watch(chickenProvider).chickens;
    final isEdit = widget.existing != null;
    final chickenExists = _chickenId != 0 &&
        chickens.any((c) => c.id == _chickenId);
    final selected = isEdit && chickenExists
        ? chickens.firstWhere((c) => c.id == _chickenId)
        : null;
    final selectedList =
        chickens.where((c) => _chickenIds.contains(c.id)).toList();
    final singleSelected =
        !isEdit && selectedList.length == 1 ? selectedList.first : null;
    final showLabelField = isEdit ? !chickenExists : _chickenIds.isEmpty;
    final statusAfter = ChickenHealth.statusAfter(_eventType);

    return AlertDialog(
      title: Text(isEdit
          ? 'Ubah Catatan Kesehatan'
          : 'Catat Event Kesehatan'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DropdownButtonFormField<String>(
              value: _eventType,
              decoration: const InputDecoration(labelText: 'Event'),
              items: ChickenHealth.eventTypes
                  .map((ev) => DropdownMenuItem(
                        value: ev,
                        child: Text(ChickenHealth.eventLabel(ev)),
                      ))
                  .toList(),
              onChanged: (value) {
                if (value != null) setState(() => _eventType = value);
              },
            ),
            const SizedBox(height: 8),
            TextField(
              readOnly: true,
              decoration: const InputDecoration(
                labelText: 'Tanggal & jam',
                suffixIcon: Icon(Icons.event),
              ),
              controller: _dateController,
              onTap: _pickDateTime,
            ),
            const SizedBox(height: 8),
            if (isEdit)
              DropdownButtonFormField<int>(
                value: chickenExists ? _chickenId : 0,
                decoration:
                    const InputDecoration(labelText: 'Ayam (register)'),
                items: [
                  const DropdownMenuItem(
                    value: 0,
                    child: Text('— Kandang / umum (tanpa ayam tertentu) —'),
                  ),
                  ...chickens.map((c) => DropdownMenuItem(
                        value: c.id,
                        child: Text(
                            '${c.displayName} (status: ${Chicken.statusLabel(c.status)})'),
                      )),
                ],
                onChanged: (value) {
                  setState(() => _chickenId = value ?? 0);
                },
              )
            else ...[
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Ayam register — bisa pilih lebih dari satu',
                      style: TextStyle(
                          fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                  Text(
                    _chickenIds.isEmpty
                        ? 'tanpa ayam tertentu'
                        : '${_chickenIds.length} ayam dipilih',
                    style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Container(
                constraints: const BoxConstraints(maxHeight: 180),
                decoration: BoxDecoration(
                  border: Border.all(color: Colors.grey.shade300),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: SingleChildScrollView(
                  child: Column(
                    children: [
                      CheckboxListTile(
                        value: _chickenIds.isEmpty,
                        onChanged: (_) => setState(_chickenIds.clear),
                        title: const Text(
                            '— Kandang / umum (tanpa ayam tertentu) —',
                            style: TextStyle(fontSize: 13)),
                        dense: true,
                        contentPadding:
                            const EdgeInsets.symmetric(horizontal: 4),
                        controlAffinity: ListTileControlAffinity.leading,
                      ),
                      ...chickens.map((c) => CheckboxListTile(
                            value: _chickenIds.contains(c.id),
                            onChanged: (checked) {
                              setState(() {
                                if (checked == true) {
                                  _chickenIds.add(c.id);
                                } else {
                                  _chickenIds.remove(c.id);
                                }
                              });
                            },
                            title: Text(
                              '${c.displayName} (status: ${Chicken.statusLabel(c.status)})',
                              style: const TextStyle(fontSize: 13),
                            ),
                            dense: true,
                            contentPadding:
                                const EdgeInsets.symmetric(horizontal: 4),
                            controlAffinity: ListTileControlAffinity.leading,
                          )),
                    ],
                  ),
                ),
              ),
            ],
            if (selected != null) ...[
              const SizedBox(height: 8),
              _statusInfo(selected, statusAfter),
            ] else if (!isEdit && selectedList.length > 1) ...[
              const SizedBox(height: 8),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.orange.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  '${selectedList.length} catatan akan dibuat sekaligus (satu per ayam) '
                  'dengan tanggal & detail yang sama: '
                  '${selectedList.map((c) => c.code).join(', ')}. '
                  '${statusAfter == null ? 'Event pengobatan tidak mengubah status ayam di Register.' : 'Status "${Chicken.statusLabel(statusAfter)}" diterapkan ke tiap ayam bila event ini yang terbaru untuknya.'}',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
            ] else if (singleSelected != null) ...[
              const SizedBox(height: 8),
              _statusInfo(singleSelected, statusAfter),
            ],
            if (showLabelField) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _nameController,
                decoration: const InputDecoration(
                  labelText: 'Keterangan ayam / kandang (opsional)',
                  hintText: 'cth: 3 ekor di kandang B',
                ),
              ),
            ],
            const SizedBox(height: 8),
            TextField(
              controller: _symptomsController,
              decoration: const InputDecoration(
                labelText: 'Gejala / keluhan',
                hintText: 'cth: lemas, nafsu makan turun, diare',
              ),
              maxLines: 2,
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _treatmentController,
              decoration: const InputDecoration(
                labelText: 'Tindakan / obat (opsional)',
                hintText: 'cth: vitamin + antibiotik, dipisah kandang',
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _notesController,
              decoration: const InputDecoration(
                labelText: 'Catatan (opsional)',
              ),
              maxLines: 2,
            ),
            if (_errorText != null) ...[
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
                  _errorText!,
                  style: TextStyle(color: Colors.red[800], fontSize: 13),
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _isSaving ? null : () => Navigator.pop(context),
          child: const Text('Batal'),
        ),
        ElevatedButton(
          onPressed: _isSaving ? null : () => _submit(chickens),
          child: _isSaving
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : Text(!isEdit && _chickenIds.length > 1
                  ? 'Simpan ${_chickenIds.length} Catatan'
                  : 'Simpan'),
        ),
      ],
    );
  }
}
