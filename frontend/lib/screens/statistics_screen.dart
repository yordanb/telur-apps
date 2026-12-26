import 'package:flutter/material.dart';
import '../widgets/responsive.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../models/chicken_health.dart';
import '../providers/egg_production_provider.dart';
import '../providers/chicken_management_provider.dart';
import '../providers/cost_record_provider.dart';
import '../providers/egg_sale_provider.dart';
import '../providers/chicken_health_provider.dart';
import '../services/sync_service.dart';
import 'chicken_health_screen.dart';

class StatisticsScreen extends ConsumerWidget {
  const StatisticsScreen({super.key});

  static const Map<String, Color> _healthColors = {
    'sakit': Colors.red,
    'pengobatan': Colors.blue,
    'pulih': Colors.green,
    'mati': Colors.blueGrey,
  };

  static const Map<String, IconData> _healthIcons = {
    'sakit': Icons.sick,
    'pengobatan': Icons.medication,
    'pulih': Icons.favorite,
    'mati': Icons.bedtime,
  };

  /// Kunci tanggal lokal YYYY-MM-DD untuk mencocokkan hari produksi & event.
  static String _dayKey(DateTime d) {
    final l = d.toLocal();
    return '${l.year.toString().padLeft(4, '0')}-'
        '${l.month.toString().padLeft(2, '0')}-'
        '${l.day.toString().padLeft(2, '0')}';
  }

  /// Catatan kesehatan 7 hari terakhir (termasuk hari ini), terbaru di atas.
  List<ChickenHealth> _healthLast7Days(WidgetRef ref) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final start = DateTime(today.year, today.month, today.day - 6);
    final end = today.add(const Duration(days: 1));
    return ref.watch(chickenHealthProvider).items.where((h) {
      final d = h.date.toLocal();
      return !d.isBefore(start) && d.isBefore(end);
    }).toList();
  }

  Future<void> _loadData(WidgetRef ref) async {
    await SyncService.syncAll();
    await Future.wait([
      ref.read(eggProductionProvider.notifier).fetchProductions(),
      ref.read(chickenManagementProvider.notifier).fetchManagements(),
      ref.read(costRecordProvider.notifier).fetchRecords(),
      ref.read(eggSaleProvider.notifier).fetchSales(),
      ref.read(chickenHealthProvider.notifier).fetchHealths(),
    ]);
    ref.invalidate(pendingCountProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Statistik'),
      ),
      body: RefreshIndicator(
        onRefresh: () => _loadData(ref),
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: ResponsiveInsets.all(context, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildEggProductionChart(context, ref),
              const SizedBox(height: 24),
              _buildHealthEventsCard(context, ref),
              const SizedBox(height: 24),
              _buildSalesChart(context, ref),
              const SizedBox(height: 24),
              _buildChickenChart(context, ref),
              const SizedBox(height: 24),
              _buildCostChart(context, ref),
              const SizedBox(height: 24),
              _buildSummaryCards(context, ref),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildEggProductionChart(BuildContext context, WidgetRef ref) {
    final eggState = ref.watch(eggProductionProvider);
    final productions = eggState.productions.take(7).toList();

    if (productions.isEmpty) {
      return _buildEmptyChart(context, 'Produksi Telur');
    }

    // Hari dengan event sakit/mati (7 hari terakhir) ditandai titik merah.
    final sickDayKeys = <String>{
      for (final h in _healthLast7Days(ref))
        if (h.eventType == 'sakit' || h.eventType == 'mati') _dayKey(h.date),
    };
    final hasSickMarker =
        productions.any((p) => sickDayKeys.contains(_dayKey(p.date)));

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Produksi Telur (7 Hari Terakhir)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 210,
              child: BarChart(
                BarChartData(
                  alignment: BarChartAlignment.spaceAround,
                  maxY: productions.map((p) => p.totalEggs.toDouble()).reduce((a, b) => a > b ? a : b) * 1.2,
                  barTouchData: BarTouchData(enabled: true),
                  titlesData: FlTitlesData(
                    show: true,
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 34,
                        getTitlesWidget: (value, meta) {
                          final index = value.toInt();
                          if (index >= 0 && index < productions.length) {
                            final date = productions[index].date;
                            final isSick = sickDayKeys.contains(_dayKey(date));
                            return Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    DateFormat('dd/MM').format(date.toLocal()),
                                    style: const TextStyle(fontSize: 10),
                                  ),
                                  if (isSick)
                                    Container(
                                      margin: const EdgeInsets.only(top: 2),
                                      width: 7,
                                      height: 7,
                                      decoration: const BoxDecoration(
                                        color: Colors.red,
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                ],
                              ),
                            );
                          }
                          return const Text('');
                        },
                      ),
                    ),
                    leftTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 40,
                        getTitlesWidget: (value, meta) {
                          return Text(
                            value.toInt().toString(),
                            style: const TextStyle(fontSize: 10),
                          );
                        },
                      ),
                    ),
                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  ),
                  borderData: FlBorderData(show: false),
                  barGroups: productions.asMap().entries.map((entry) {
                    return BarChartGroupData(
                      x: entry.key,
                      barRods: [
                        BarChartRodData(
                          toY: entry.value.totalEggs.toDouble(),
                          color: Colors.orange,
                          width: 16,
                          borderRadius: const BorderRadius.only(
                            topLeft: Radius.circular(4),
                            topRight: Radius.circular(4),
                          ),
                        ),
                      ],
                    );
                  }).toList(),
                ),
              ),
            ),
            if (hasSickMarker) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Container(
                    width: 7,
                    height: 7,
                    decoration: const BoxDecoration(
                      color: Colors.red,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Titik merah di tanggal = ada catatan ayam sakit/mati.',
                      style: Theme.of(context)
                          .textTheme
                          .bodySmall
                          ?.copyWith(color: Colors.grey[700]),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// Kesehatan ayam 7 hari terakhir: event sakit/pengobatan/pulih/mati
  /// (terbaru di atas) + penanda bila terjadi pada hari tanpa catatan
  /// produksi telur — untuk mengevaluasi hari tanpa produksi.
  Widget _buildHealthEventsCard(BuildContext context, WidgetRef ref) {
    final healthState = ref.watch(chickenHealthProvider);
    final events = _healthLast7Days(ref);
    final eggState = ref.watch(eggProductionProvider);
    final canCheckProduction = eggState.error == null;
    final productionDays =
        eggState.productions.map((p) => _dayKey(p.date)).toSet();
    final noProductionCount = canCheckProduction
        ? events
            .where((h) => !productionDays.contains(_dayKey(h.date)))
            .length
        : 0;
    final shown = events.take(8).toList();

    void openHealthScreen() {
      Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => const ChickenHealthScreen()),
      );
    }

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Kesehatan Ayam (7 Hari Terakhir)',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                ),
                TextButton(
                  onPressed: openHealthScreen,
                  child: const Text('Kelola'),
                ),
              ],
            ),
            if (healthState.isLoading && healthState.items.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Center(
                  child: SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              )
            else if (events.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  children: [
                    Icon(Icons.health_and_safety_outlined,
                        color: Colors.grey[500]),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Belum ada catatan kesehatan dalam 7 hari terakhir.',
                        style: TextStyle(color: Colors.grey[600]),
                      ),
                    ),
                  ],
                ),
              )
            else ...[
              Text(
                '${events.length} kejadian'
                '${noProductionCount > 0 ? ' • $noProductionCount kejadian pada hari tanpa catatan produksi telur' : ''}',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: noProductionCount > 0
                          ? Colors.red[700]
                          : Colors.grey[700],
                      fontWeight: noProductionCount > 0
                          ? FontWeight.w600
                          : FontWeight.normal,
                    ),
              ),
              const SizedBox(height: 10),
              for (final h in shown)
                _buildHealthRow(
                  context,
                  h,
                  hasProduction:
                      !canCheckProduction || productionDays.contains(_dayKey(h.date)),
                ),
              if (events.length > shown.length)
                Align(
                  alignment: Alignment.center,
                  child: TextButton(
                    onPressed: openHealthScreen,
                    child: Text('Lihat semua (${events.length} kejadian)'),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildHealthRow(BuildContext context, ChickenHealth h,
      {required bool hasProduction}) {
    final color = _healthColors[h.eventType] ?? Colors.grey;
    final bodySmall = Theme.of(context).textTheme.bodySmall;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(
              _healthIcons[h.eventType] ?? Icons.health_and_safety,
              size: 18,
              color: color,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      ChickenHealth.eventLabel(h.eventType),
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: color,
                      ),
                    ),
                    Text(
                      h.chickenLabel,
                      style: Theme.of(context)
                          .textTheme
                          .bodyMedium
                          ?.copyWith(fontWeight: FontWeight.w600),
                    ),
                    Text(
                      DateFormat('dd MMM HH:mm').format(h.date.toLocal()),
                      style: bodySmall?.copyWith(color: Colors.grey[600]),
                    ),
                    if (!hasProduction)
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 6, vertical: 1),
                        decoration: BoxDecoration(
                          color: Colors.amber.withValues(alpha: 0.18),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          'tanpa catatan produksi',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: Colors.amber[900],
                          ),
                        ),
                      ),
                  ],
                ),
                if (h.symptoms != null && h.symptoms!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text('Gejala: ${h.symptoms}', style: bodySmall),
                  ),
                if (h.treatment != null && h.treatment!.isNotEmpty)
                  Text('Tindakan: ${h.treatment}', style: bodySmall),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSalesChart(BuildContext context, WidgetRef ref) {
    final saleState = ref.watch(eggSaleProvider);

    final now = DateTime.now();
    final List<double> revenues = [];

    for (int i = 6; i >= 0; i--) {
      final date = now.subtract(Duration(days: i));
      final dayStart = DateTime(date.year, date.month, date.day);
      final dayEnd = dayStart.add(const Duration(days: 1));

      final revenue = saleState.sales
          .where((s) => s.date.isAfter(dayStart) && s.date.isBefore(dayEnd))
          .fold<double>(0, (sum, s) => sum + s.totalPrice);

      revenues.add(revenue);
    }

    if (revenues.every((r) => r == 0)) {
      return _buildEmptyChart(context, 'Pendapatan');
    }

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Pendapatan Penjualan (7 Hari Terakhir)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 200,
              child: BarChart(
                BarChartData(
                  alignment: BarChartAlignment.spaceAround,
                  maxY: revenues.reduce((a, b) => a > b ? a : b) * 1.2,
                  barTouchData: BarTouchData(enabled: true),
                  titlesData: FlTitlesData(
                    show: true,
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        getTitlesWidget: (value, meta) {
                          final index = value.toInt();
                          if (index >= 0 && index < 7) {
                            final date =
                                now.subtract(Duration(days: 6 - index));
                            return Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Text(
                                DateFormat('dd/MM').format(date),
                                style: const TextStyle(fontSize: 10),
                              ),
                            );
                          }
                          return const Text('');
                        },
                      ),
                    ),
                    leftTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 60,
                        getTitlesWidget: (value, meta) {
                          return Text(
                            '${(value / 1000).toInt()}k',
                            style: const TextStyle(fontSize: 10),
                          );
                        },
                      ),
                    ),
                    topTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false)),
                    rightTitles: const AxisTitles(
                        sideTitles: SideTitles(showTitles: false)),
                  ),
                  borderData: FlBorderData(show: false),
                  barGroups: revenues.asMap().entries.map((entry) {
                    return BarChartGroupData(
                      x: entry.key,
                      barRods: [
                        BarChartRodData(
                          toY: entry.value,
                          color: Colors.teal,
                          width: 16,
                          borderRadius: const BorderRadius.only(
                            topLeft: Radius.circular(4),
                            topRight: Radius.circular(4),
                          ),
                        ),
                      ],
                    );
                  }).toList(),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildChickenChart(BuildContext context, WidgetRef ref) {
    final chickenState = ref.watch(chickenManagementProvider);
    final managements = chickenState.managements.take(7).toList();

    if (managements.isEmpty) {
      return _buildEmptyChart(context, 'Data Ayam');
    }

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Jumlah Ayam (7 Hari Terakhir)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 200,
              child: LineChart(
                LineChartData(
                  gridData: const FlGridData(show: true),
                  titlesData: FlTitlesData(
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        getTitlesWidget: (value, meta) {
                          final index = value.toInt();
                          if (index >= 0 && index < managements.length) {
                            return Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Text(
                                DateFormat('dd/MM').format(managements[index].date),
                                style: const TextStyle(fontSize: 10),
                              ),
                            );
                          }
                          return const Text('');
                        },
                      ),
                    ),
                    leftTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 40,
                        getTitlesWidget: (value, meta) {
                          return Text(
                            value.toInt().toString(),
                            style: const TextStyle(fontSize: 10),
                          );
                        },
                      ),
                    ),
                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  ),
                  borderData: FlBorderData(show: true),
                  lineBarsData: [
                    LineChartBarData(
                      spots: managements.asMap().entries.map((entry) {
                        return FlSpot(entry.key.toDouble(), entry.value.totalChickens.toDouble());
                      }).toList(),
                      isCurved: true,
                      color: Colors.green,
                      barWidth: 3,
                      dotData: const FlDotData(show: true),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCostChart(BuildContext context, WidgetRef ref) {
    final costState = ref.watch(costRecordProvider);

    bool isFeedCost(dynamic r) =>
        (r.category as String).toLowerCase() == 'pakan';

    // Calculate total costs for last 7 days (pakan dari Biaya)
    final now = DateTime.now();
    final List<double> feedCosts = [];
    final List<double> otherCosts = [];

    for (int i = 6; i >= 0; i--) {
      final date = now.subtract(Duration(days: i));
      final dayStart = DateTime(date.year, date.month, date.day);
      final dayEnd = dayStart.add(const Duration(days: 1));

      final feedCost = costState.records
          .where((r) =>
              isFeedCost(r) &&
              r.date.isAfter(dayStart) &&
              r.date.isBefore(dayEnd))
          .fold<double>(0, (sum, r) => sum + r.amount);

      final otherCost = costState.records
          .where((r) =>
              !isFeedCost(r) &&
              r.date.isAfter(dayStart) &&
              r.date.isBefore(dayEnd))
          .fold<double>(0, (sum, r) => sum + r.amount);

      feedCosts.add(feedCost);
      otherCosts.add(otherCost);
    }

    if (feedCosts.every((c) => c == 0) && otherCosts.every((c) => c == 0)) {
      return _buildEmptyChart(context, 'Biaya');
    }

    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Biaya (7 Hari Terakhir)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 200,
              child: BarChart(
                BarChartData(
                  alignment: BarChartAlignment.spaceAround,
                  maxY: [...feedCosts, ...otherCosts].reduce((a, b) => a > b ? a : b) * 1.2,
                  barTouchData: BarTouchData(enabled: true),
                  titlesData: FlTitlesData(
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        getTitlesWidget: (value, meta) {
                          final index = value.toInt();
                          if (index >= 0 && index < 7) {
                            final date = now.subtract(Duration(days: 6 - index));
                            return Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Text(
                                DateFormat('dd/MM').format(date),
                                style: const TextStyle(fontSize: 10),
                              ),
                            );
                          }
                          return const Text('');
                        },
                      ),
                    ),
                    leftTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 60,
                        getTitlesWidget: (value, meta) {
                          return Text(
                            '${(value / 1000).toInt()}k',
                            style: const TextStyle(fontSize: 10),
                          );
                        },
                      ),
                    ),
                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  ),
                  borderData: FlBorderData(show: false),
                  barGroups: List.generate(7, (index) {
                    return BarChartGroupData(
                      x: index,
                      barRods: [
                        BarChartRodData(
                          toY: feedCosts[index],
                          color: Colors.brown,
                          width: 8,
                        ),
                        BarChartRodData(
                          toY: otherCosts[index],
                          color: Colors.red,
                          width: 8,
                        ),
                      ],
                    );
                  }),
                ),
              ),
            ),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _buildLegendItem('Pakan', Colors.brown),
                const SizedBox(width: 16),
                _buildLegendItem('Lainnya', Colors.red),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLegendItem(String label, Color color) {
    return Row(
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 4),
        Text(label, style: const TextStyle(fontSize: 12)),
      ],
    );
  }

  Widget _buildSummaryCards(BuildContext context, WidgetRef ref) {
    final eggState = ref.watch(eggProductionProvider);
    final chickenState = ref.watch(chickenManagementProvider);
    final costState = ref.watch(costRecordProvider);

    final totalEggs = eggState.productions.fold<int>(0, (sum, p) => sum + p.totalEggs);
    final totalChickens = chickenState.managements.isNotEmpty
        ? chickenState.managements.first.totalChickens
        : 0;
    // Biaya pakan kini dari Biaya kategori pakan (pembelian dicatat di Biaya).
    final totalFeedCost = costState.records
        .where((r) => r.category.toLowerCase() == 'pakan')
        .fold<double>(0, (sum, r) => sum + r.amount);
    final totalOtherCost = costState.records
        .where((r) => r.category.toLowerCase() != 'pakan')
        .fold<double>(0, (sum, r) => sum + r.amount);
    final saleState = ref.watch(eggSaleProvider);
    final totalRevenue = saleState.sales.fold<double>(0, (sum, s) => sum + s.totalPrice);
    final soldButir = saleState.sales
        .where((s) => s.unit == 'butir')
        .fold<double>(0, (sum, s) => sum + s.quantity);
    final soldKg = saleState.sales
        .where((s) => s.unit == 'kg')
        .fold<double>(0, (sum, s) => sum + s.quantity);

    final formatter = NumberFormat('#,###', 'id_ID');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Ringkasan Total',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        GridView.count(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisCount: ResponsiveGrid.columns(context),
          crossAxisSpacing: 12,
          mainAxisSpacing: 12,
          children: [
            _buildSummaryCard(
              context,
              icon: Icons.egg,
              title: 'Total Telur',
              value: formatter.format(totalEggs),
              color: Colors.orange,
            ),
            _buildSummaryCard(
              context,
              icon: Icons.pets,
              title: 'Total Ayam',
              value: formatter.format(totalChickens),
              color: Colors.green,
            ),
            _buildSummaryCard(
              context,
              icon: Icons.grain,
              title: 'Total Biaya Pakan',
              value: 'Rp ${formatter.format(totalFeedCost)}',
              color: Colors.brown,
            ),
            _buildSummaryCard(
              context,
              icon: Icons.attach_money,
              title: 'Total Biaya Lain',
              value: 'Rp ${formatter.format(totalOtherCost)}',
              color: Colors.red,
            ),
            _buildSummaryCard(
              context,
              icon: Icons.payments,
              title: 'Total Pendapatan',
              value: 'Rp ${formatter.format(totalRevenue)}',
              color: Colors.teal,
            ),
            _buildSummaryCard(
              context,
              icon: Icons.shopping_cart,
              title: 'Telur Terjual',
              value:
                  '${formatter.format(soldButir)} butir • ${soldKg.toStringAsFixed(1)} kg',
              color: Colors.blue,
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildSummaryCard(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String value,
    required Color color,
  }) {
    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 32, color: color),
            const SizedBox(height: 8),
            Text(
              value,
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 16,
                color: color,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 4),
            Text(
              title,
              style: Theme.of(context).textTheme.bodySmall,
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyChart(BuildContext context, String title) {
    return Card(
      child: Padding(
        padding: ResponsiveInsets.all(context, 16),
        child: Column(
          children: [
            Text(
              title,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 32),
            const Icon(Icons.bar_chart, size: 48, color: Colors.grey),
            const SizedBox(height: 8),
            const Text('Belum ada data'),
          ],
        ),
      ),
    );
  }
}
