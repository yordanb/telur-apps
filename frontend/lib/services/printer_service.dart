import 'package:esc_pos_utils_plus/esc_pos_utils_plus.dart';
import 'package:intl/intl.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/egg_sale.dart';

/// Hasil operasi printer yang ramah ditampilkan ke pengguna.
class PrinterResult {
  const PrinterResult(this.ok, this.message);

  final bool ok;
  final String message;
}

/// Layanan printer thermal Bluetooth 58mm untuk struk penjualan.
///
/// Alur: minta izin → pilih dari perangkat ter-pairing → simpan MAC
/// → hubungkan → kirim byte ESC/POS. Printer harus di-pairing dulu
/// lewat Pengaturan Bluetooth HP.
class PrinterService {
  static const _nameKey = 'printer_name';
  static const _macKey = 'printer_mac';

  static Future<(String?, String?)> savedPrinter() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getString(_nameKey), prefs.getString(_macKey));
  }

  static Future<void> savePrinter(String name, String mac) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_nameKey, name);
    await prefs.setString(_macKey, mac);
  }

  static Future<void> forgetPrinter() async {
    await PrintBluetoothThermal.disconnect;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_nameKey);
    await prefs.remove(_macKey);
  }

  /// Minta izin Bluetooth (wajib Android 12+). False = ditolak permanen.
  static Future<bool> ensurePermissions() async {
    final statuses = await [
      Permission.bluetoothScan,
      Permission.bluetoothConnect,
    ].request();
    return (statuses[Permission.bluetoothScan]?.isGranted ?? true) &&
        (statuses[Permission.bluetoothConnect]?.isGranted ?? true);
  }

  static Future<bool> get bluetoothOn =>
      PrintBluetoothThermal.bluetoothEnabled;

  static Future<bool> get isConnected =>
      PrintBluetoothThermal.connectionStatus;

  static Future<List<BluetoothInfo>> pairedDevices() =>
      PrintBluetoothThermal.pairedBluetooths;

  static Future<bool> connect(String mac) =>
      PrintBluetoothThermal.connect(macPrinterAddress: mac);

  static Future<bool> disconnect() => PrintBluetoothThermal.disconnect;

  /// Bangun byte struk penjualan 58mm (format standar UMKM).
  static Future<List<int>> buildReceipt(
      EggSale sale, String cashier) async {
    final profile = await CapabilityProfile.load();
    final generator = Generator(PaperSize.mm58, profile);
    final money = NumberFormat('#,###', 'id_ID');
    final date = DateFormat('dd/MM/yyyy HH:mm').format(sale.date);
    List<int> bytes = [];

    bytes += generator.text('ENDOG',
        styles: PosStyles(
            align: PosAlign.center, bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.text('Struk Penjualan Telur',
        styles: PosStyles(align: PosAlign.center));
    bytes += generator.hr();
    bytes += generator.text('No: ${sale.id > 0 ? sale.id : '-'}');
    bytes += generator.text('Tgl: $date');
    bytes += generator.text('Kasir: $cashier');
    bytes += generator.hr();
    bytes += generator.row([
      PosColumn(
          text: sale.quantityLabel,
          width: 7,
          styles: PosStyles(align: PosAlign.left)),
      PosColumn(
          text: 'Rp ${money.format(sale.pricePerUnit)}',
          width: 5,
          styles: PosStyles(align: PosAlign.right)),
    ]);
    bytes += generator.text('TOTAL',
        styles: PosStyles(bold: true, height: PosTextSize.size2, width: PosTextSize.size2));
    bytes += generator.text('Rp ${money.format(sale.totalPrice)}',
        styles: PosStyles(
            align: PosAlign.right,
            bold: true,
            height: PosTextSize.size2,
            width: PosTextSize.size2));
    bytes += generator.hr();
    if (sale.notes != null && sale.notes!.isNotEmpty) {
      bytes += generator.text('Catatan: ${sale.notes}');
    }
    bytes += generator.text('Terima kasih',
        styles: PosStyles(align: PosAlign.center));
    bytes += generator.feed(2);
    bytes += generator.cut();
    return bytes;
  }

  /// Cetak struk: pastikan izin + koneksi (pakai printer tersimpan),
  /// lalu kirim. Tidak pernah throw — hasilnya di [PrinterResult].
  static Future<PrinterResult> printSale(
      EggSale sale, String cashier) async {
    try {
      if (!await ensurePermissions()) {
        return const PrinterResult(
            false, 'Izin Bluetooth ditolak. Aktifkan di Pengaturan HP.');
      }
      if (!await bluetoothOn) {
        return const PrinterResult(
            false, 'Bluetooth mati. Nyalakan dulu lalu coba lagi.');
      }
      final (_, mac) = await savedPrinter();
      if (mac == null || mac.isEmpty) {
        return const PrinterResult(
            false, 'Belum ada printer. Pilih dulu di Pengaturan > Printer.');
      }
      if (!await isConnected) {
        if (!await connect(mac)) {
          return const PrinterResult(
              false, 'Gagal terhubung. Pastikan printer menyala & dekat.');
        }
      }
      final bytes = await buildReceipt(sale, cashier);
      final ok = await PrintBluetoothThermal.writeBytes(bytes);
      return ok
          ? const PrinterResult(true, 'Struk terkirim ke printer')
          : const PrinterResult(false, 'Gagal mencetak. Coba lagi.');
    } catch (e) {
      return PrinterResult(false, 'Gagal mencetak: $e');
    }
  }
}
