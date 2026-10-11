import 'package:flutter/material.dart';
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import '../services/printer_service.dart';

/// Pastikan printer siap: izin → bluetooth → hubungkan printer tersimpan.
/// Jika belum ada printer tersimpan, tampilkan dialog pilih perangkat.
/// Kembalikan true bila terhubung (kecuali [forPrintingOnly] dipakai
/// untuk alur pilih-di-pengaturan — lihat [pickPrinter]).
Future<bool> ensurePrinterReady(BuildContext context) async {
  if (!await PrinterService.ensurePermissions()) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Izin Bluetooth ditolak. Aktifkan di Pengaturan HP.'),
          backgroundColor: Colors.red,
        ),
      );
    }
    return false;
  }
  if (!await PrinterService.bluetoothOn) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Bluetooth mati. Nyalakan dulu lalu coba lagi.'),
          backgroundColor: Colors.red,
        ),
      );
    }
    return false;
  }
  final (savedName, savedMac) = await PrinterService.savedPrinter();
  if (savedMac != null && savedMac.isNotEmpty) {
    if (await PrinterService.isConnected) return true;
    final ok = await PrinterService.connect(savedMac);
    if (context.mounted && !ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
              'Gagal terhubung ke ${savedName ?? 'printer'}. Pastikan menyala & dekat.'),
          backgroundColor: Colors.red,
        ),
      );
    }
    return ok;
  }
  return pickPrinter(context);
}

/// Dialog daftar perangkat ter-pairing → hubungkan + simpan.
Future<bool> pickPrinter(BuildContext context) async {
  List<BluetoothInfo> devices = [];
  try {
    devices = await PrinterService.pairedDevices();
  } catch (_) {
    devices = [];
  }
  if (!context.mounted) return false;

  final chosen = await showDialog<BluetoothInfo>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: const Text('Pilih Printer'),
      content: SizedBox(
        width: double.maxFinite,
        child: devices.isEmpty
            ? const Text(
                'Tidak ada perangkat ter-pairing.\n\nPairing dulu printer thermal '
                'lewat Pengaturan Bluetooth HP, lalu buka lagi dialog ini.')
            : ListView.builder(
                shrinkWrap: true,
                itemCount: devices.length,
                itemBuilder: (_, i) => ListTile(
                  leading: const Icon(Icons.print),
                  title: Text(devices[i].name.isEmpty
                      ? '(tanpa nama)'
                      : devices[i].name),
                  subtitle: Text(devices[i].macAdress),
                  onTap: () => Navigator.pop(dialogContext, devices[i]),
                ),
              ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext),
          child: const Text('Batal'),
        ),
      ],
    ),
  );

  if (chosen == null || !context.mounted) return false;
  final ok = await PrinterService.connect(chosen.macAdress);
  if (ok) {
    await PrinterService.savePrinter(chosen.name, chosen.macAdress);
  }
  if (context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(ok
            ? 'Terhubung ke ${chosen.name}'
            : 'Gagal terhubung. Pastikan printer menyala & dekat.'),
        backgroundColor: ok ? Colors.green : Colors.red,
      ),
    );
  }
  return ok;
}
