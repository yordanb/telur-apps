import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/chicken_health.dart';
import '../services/api_service.dart';
import '../services/local_storage_service.dart';
import '../services/sync_service.dart';
import 'chicken_provider.dart';

// ============== State ==============
class ChickenHealthState {
  final List<ChickenHealth> items;
  final bool isLoading;
  final String? error;

  const ChickenHealthState({
    this.items = const [],
    this.isLoading = false,
    this.error,
  });

  ChickenHealthState copyWith({
    List<ChickenHealth>? items,
    bool? isLoading,
    String? error,
    bool clearError = false,
  }) {
    return ChickenHealthState(
      items: items ?? this.items,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
    );
  }
}

/// Urut dari data terakhir: tanggal event terbaru di atas (id terbesar
/// menang bila tanggal sama).
List<ChickenHealth> _sortLatest(List<ChickenHealth> items) {
  final list = List<ChickenHealth>.from(items);
  list.sort((a, b) {
    final byDate = b.date.compareTo(a.date);
    if (byDate != 0) return byDate;
    return b.id.compareTo(a.id);
  });
  return list;
}

// ============== Notifier ==============
class ChickenHealthNotifier extends Notifier<ChickenHealthState> {
  static const _endpoint = '/chicken-health/';
  static const _bulkEndpoint = '/chicken-health/bulk';
  static const _queueKey = LocalStorageService.chickenHealthQueueKey;
  static const _cacheKey = LocalStorageService.chickenHealthCacheKey;

  @override
  ChickenHealthState build() {
    Future.microtask(() => fetchHealths());
    return const ChickenHealthState();
  }

  Future<void> fetchHealths() async {
    state = state.copyWith(isLoading: true, clearError: true);

    try {
      final response = await ApiService.get('$_endpoint?limit=200');
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        final items = data
            .map((json) => ChickenHealth.fromJson(json))
            .toList();
        await LocalStorageService.writeList(
            _cacheKey, items.map((e) => e.toCacheJson()).toList());
        state = ChickenHealthState(items: _sortLatest(items));
      }
    } catch (e) {
      // Offline: tampilkan antrean + cache terakhir (tetap terbaru di atas).
      final cached = await LocalStorageService.readList(_cacheKey);
      final queued = await LocalStorageService.readList(_queueKey);
      state = ChickenHealthState(
        error: e.toString(),
        items: _sortLatest([
          ...parseList(queued, ChickenHealth.fromJson),
          ...parseList(cached, ChickenHealth.fromJson),
        ]),
      );
    }
  }

  /// Segarkan register ayam: status ayam bisa berubah mengikuti event
  /// sakit/pulih/mati terbaru.
  void _refreshChickens() {
    Future.microtask(() => ref.read(chickenProvider.notifier).fetchChickens());
  }

  Future<SaveResult> createHealth(ChickenHealth h) async {
    try {
      final response = await ApiService.post(_endpoint, h.toJson());
      if (response.statusCode == 200 || response.statusCode == 201) {
        final created = ChickenHealth.fromJson(jsonDecode(response.body));
        state = state.copyWith(
          items: _sortLatest([...state.items, created]),
        );
        _refreshChickens();
        return SaveResult.synced;
      }
      return SaveResult.failed;
    } catch (_) {
      // Jaringan gagal → antrekan lokal dengan id sementara negatif.
      final queued = _queuedJson(h, SyncService.tempId());
      final queue = await LocalStorageService.readList(_queueKey);
      queue.add(queued);
      await LocalStorageService.writeList(_queueKey, queue);
      state = state.copyWith(
        items: _sortLatest([...state.items, ChickenHealth.fromJson(queued)]),
      );
      ref.invalidate(pendingCountProvider);
      return SaveResult.queued;
    }
  }

  /// Catat satu event yang sama untuk beberapa ayam sekaligus.
  ///
  /// Online: memakai `/chicken-health/bulk` (server membuat satu catatan per
  /// ayam). Offline: setiap ayam masuk antrean sebagai catatan terpisah.
  Future<SaveResult> createHealthMany(List<ChickenHealth> items) async {
    if (items.isEmpty) return SaveResult.failed;
    if (items.length == 1) return createHealth(items.first);

    final first = items.first;
    final chickenIds =
        items.map((e) => e.chickenId).whereType<int>().toList();
    if (chickenIds.isEmpty) return SaveResult.failed;

    try {
      final response = await ApiService.post(_bulkEndpoint, {
        'date': first.date.toIso8601String(),
        'event_type': first.eventType,
        'chicken_ids': chickenIds,
        'symptoms': first.symptoms,
        'treatment': first.treatment,
        'notes': first.notes,
      });
      if (response.statusCode == 200 || response.statusCode == 201) {
        final List<dynamic> data = jsonDecode(response.body);
        final created =
            data.map((json) => ChickenHealth.fromJson(json)).toList();
        state = state.copyWith(
          items: _sortLatest([...state.items, ...created]),
        );
        _refreshChickens();
        return SaveResult.synced;
      }
      return SaveResult.failed;
    } catch (_) {
      final queue = await LocalStorageService.readList(_queueKey);
      final baseId = SyncService.tempId();
      final queuedItems = <ChickenHealth>[];
      for (var i = 0; i < items.length; i++) {
        final queued = _queuedJson(items[i], baseId - i);
        queue.add(queued);
        queuedItems.add(ChickenHealth.fromJson(queued));
      }
      await LocalStorageService.writeList(_queueKey, queue);
      state = state.copyWith(
        items: _sortLatest([...state.items, ...queuedItems]),
      );
      ref.invalidate(pendingCountProvider);
      return SaveResult.queued;
    }
  }

  Map<String, dynamic> _queuedJson(ChickenHealth h, int tempId) => {
        ...h.toCacheJson(),
        'id': tempId,
        'user_id': 0,
      };

  Future<bool> updateHealth(int id, ChickenHealth h) async {
    if (SyncService.isTempId(id)) {
      return _updateQueued(id, h);
    }
    try {
      final response = await ApiService.put('$_endpoint$id', h.toJson());
      if (response.statusCode == 200) {
        final updated = ChickenHealth.fromJson(jsonDecode(response.body));
        final list = List<ChickenHealth>.from(state.items);
        final index = list.indexWhere((r) => r.id == id);
        if (index != -1) list[index] = updated;
        state = state.copyWith(items: _sortLatest(list));
        _refreshChickens();
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  Future<bool> _updateQueued(int id, ChickenHealth h) async {
    final queue = await LocalStorageService.readList(_queueKey);
    final index = queue.indexWhere((item) => item['id'] == id);
    if (index == -1) return false;
    queue[index] = {
      ...h.toCacheJson(),
      'id': id,
      'user_id': 0,
      'created_at': queue[index]['created_at'],
    };
    await LocalStorageService.writeList(_queueKey, queue);
    final list = List<ChickenHealth>.from(state.items);
    final stateIndex = list.indexWhere((r) => r.id == id);
    if (stateIndex != -1) {
      list[stateIndex] = ChickenHealth.fromJson(queue[index]);
    }
    state = state.copyWith(items: _sortLatest(list));
    return true;
  }

  Future<bool> deleteHealth(int id) async {
    if (SyncService.isTempId(id)) {
      final queue = await LocalStorageService.readList(_queueKey);
      queue.removeWhere((item) => item['id'] == id);
      await LocalStorageService.writeList(_queueKey, queue);
      state = state.copyWith(
        items: state.items.where((r) => r.id != id).toList(),
      );
      ref.invalidate(pendingCountProvider);
      return true;
    }
    try {
      final response = await ApiService.delete('$_endpoint$id');
      if (response.statusCode == 200) {
        state = state.copyWith(
          items: state.items.where((r) => r.id != id).toList(),
        );
        _refreshChickens();
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }
}

final chickenHealthProvider =
    NotifierProvider<ChickenHealthNotifier, ChickenHealthState>(
        ChickenHealthNotifier.new);
