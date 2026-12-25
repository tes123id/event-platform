import 'package:passkeys/exceptions.dart';

String passkeyErrorMessage(Object error, String fallback) {
  if (error is PasskeyAuthCancelledException) {
    return 'Operasi passkey dibatalkan.';
  }
  if (error is NoCredentialsAvailableException) {
    return 'Belum ada passkey yang tersimpan di perangkat ini.';
  }
  if (error is ExcludeCredentialsCanNotBeRegisteredException) {
    return 'Passkey untuk akun ini sudah terdaftar di perangkat.';
  }
  if (error is DomainNotAssociatedException) {
    return 'Domain aplikasi belum terhubung dengan passkey. Periksa konfigurasi server.';
  }
  if (error is MissingGoogleSignInException ||
      error is SyncAccountNotAvailableException) {
    return 'Masuk ke akun Google dan aktifkan kunci layar untuk memakai passkey.';
  }
  if (error is PasskeyUnsupportedException ||
      error is DeviceNotSupportedException) {
    return 'Perangkat ini belum mendukung passkey.';
  }
  if (error is TimeoutException) {
    return 'Waktu verifikasi passkey habis. Silakan coba lagi.';
  }
  return fallback;
}
