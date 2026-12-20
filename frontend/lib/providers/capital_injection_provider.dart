import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/capital_injection.dart';
import '../services/api_service.dart';
import '../services/local_storage_service.dart';
import '../services/sync_service.dart';

// ============== State ==============
class CapitalInjectionState {
  final List<CapitalInjection> injections;
  final bool isLoading;
  final String? error;

  const CapitalInjectionState({
    this.injections = const [],
    this.isLoading = false,
    this.error,
  });

  CapitalInjectionState copyWith({
    List<CapitalInjection>? injections,
    bool? isLoading,
    String? error,
    bool clearError = false,
  }) {
    return CapitalInjectionState(
      injections: injections ?? this.injections,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
    );
  }
}

// ============== Notifier ==============
class CapitalInjectionNotifier extends Notifier<CapitalInjectionState> {
  static const _endpoint = '/capital-injections/';
  static const _queueKey = LocalStorageService.capitalInjectionQueueKey;
  static const _cacheKey = LocalStorageService.capitalInjectionCacheKey;

  @override
  CapitalInjectionState build() {
    Future.microtask(() => fetchInjections());
    return const CapitalInjectionState();
  }

  Future<void> fetchInjections() async {
    state = state.copyWith(isLoading: true, clearError: true);

    try {
      final response = await ApiService.get(_endpoint);
      if (response.statusCode == 200) {
        final List<dynamic> data = jsonDecode(response.body);
        final items = data
            .map((json) => CapitalInjection.fromJson(json))
            .toList();
        await LocalStorageService.writeList(
            _cacheKey, items.map((e) => e.toCacheJson()).toList());
        state = CapitalInjectionState(injections: items);
      }
    } catch (e) {
      // Offline: tampilkan antrean + cache terakhir.
      final cached = await LocalStorageService.readList(_cacheKey);
      final queued = await LocalStorageService.readList(_queueKey);
      state = CapitalInjectionState(
        error: e.toString(),
        injections: [
          ...parseList(queued, CapitalInjection.fromJson),
          ...parseList(cached, CapitalInjection.fromJson),
        ],
      );
    }
  }

  Future<SaveResult> createInjection(CapitalInjection ci) async {
    try {
      final response = await ApiService.post(_endpoint, ci.toJson());
      if (response.statusCode == 200 || response.statusCode == 201) {
        final newCi = CapitalInjection.fromJson(jsonDecode(response.body));
        state = state.copyWith(injections: [newCi, ...state.injections]);
        return SaveResult.synced;
      }
      return SaveResult.failed;
    } catch (_) {
      // Jaringan gagal → antrekan lokal dengan id sementara negatif.
      final queued = {
        ...ci.toJson(),
        'id': SyncService.tempId(),
        'user_id': 0,
        'cash_transaction_id': null,
        'created_at': ci.createdAt.toIso8601String(),
      };
      final queue = await LocalStorageService.readList(_queueKey);
      queue.add(queued);
      await LocalStorageService.writeList(_queueKey, queue);
      state = state.copyWith(
        injections: [
          CapitalInjection.fromJson(queued),
          ...state.injections,
        ],
      );
      ref.invalidate(pendingCountProvider);
      return SaveResult.queued;
    }
  }

  Future<bool> updateInjection(int id, CapitalInjection ci) async {
    if (SyncService.isTempId(id)) {
      return _updateQueued(id, ci);
    }
    try {
      final response = await ApiService.put('$_endpoint$id', ci.toJson());
      if (response.statusCode == 200) {
        final updated =
            CapitalInjection.fromJson(jsonDecode(response.body));
        final list = List<CapitalInjection>.from(state.injections);
        final index = list.indexWhere((r) => r.id == id);
        if (index != -1) list[index] = updated;
        state = state.copyWith(injections: list);
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  /// Edit entri yang masih di antrean: ubah antrean + state lokal.
  Future<bool> _updateQueued(int id, CapitalInjection ci) async {
    final queue = await LocalStorageService.readList(_queueKey);
    final index = queue.indexWhere((item) => item['id'] == id);
    if (index == -1) return false;
    queue[index] = {
      ...ci.toJson(),
      'id': id,
      'user_id': 0,
      'cash_transaction_id': null,
      'created_at': queue[index]['created_at'],
    };
    await LocalStorageService.writeList(_queueKey, queue);
    final list = List<CapitalInjection>.from(state.injections);
    final stateIndex = list.indexWhere((r) => r.id == id);
    if (stateIndex != -1) {
      list[stateIndex] = CapitalInjection.fromJson(queue[index]);
    }
    state = state.copyWith(injections: list);
    return true;
  }

  Future<bool> deleteInjection(int id) async {
    if (SyncService.isTempId(id)) {
      final queue = await LocalStorageService.readList(_queueKey);
      queue.removeWhere((item) => item['id'] == id);
      await LocalStorageService.writeList(_queueKey, queue);
      state = state.copyWith(
        injections:
            state.injections.where((r) => r.id != id).toList(),
      );
      ref.invalidate(pendingCountProvider);
      return true;
    }
    try {
      final response = await ApiService.delete('$_endpoint$id');
      if (response.statusCode == 200) {
        state = state.copyWith(
          injections:
              state.injections.where((r) => r.id != id).toList(),
        );
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }
}

final capitalInjectionProvider = NotifierProvider<
    CapitalInjectionNotifier, CapitalInjectionState>(
  CapitalInjectionNotifier.new,
);
