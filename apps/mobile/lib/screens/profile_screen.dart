import 'package:material_ui/material_ui.dart';

import '../app_dialog.dart';

import '../api_client.dart';
import '../app_version.dart';
import '../local_passkey.dart';
import '../models.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.api, required this.user});

  final ApiClient api;
  final AuthUser user;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  static const _brand = Color(0xFF1769FF);
  static const _slate = Color(0xFF64748B);

  late AuthUser _user;
  String _versionLabel = '';

  final _currentPasswordController = TextEditingController();
  final _newPasswordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  bool _savingPassword = false;
  String? _passwordError;

  LocalPasskeyRecord? _localPasskey;
  bool _loadingPasskey = true;
  bool _passkeyBusy = false;
  String? _passkeyError;

  @override
  void initState() {
    super.initState();
    _user = widget.user;
    _refreshUser();
    _loadVersion();
    _loadLocalPasskey();
  }

  @override
  void dispose() {
    _currentPasswordController.dispose();
    _newPasswordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _loadVersion() async {
    final label = await loadAppVersionLabel();
    if (!mounted) return;
    setState(() => _versionLabel = label);
  }

  Future<void> _refreshUser() async {
    try {
      final user = await widget.api.me();
      if (!mounted || user == null) return;
      setState(() => _user = user);
    } catch (_) {
      // Tetap tampilkan data user dari sesi saat ini.
    }
  }

  Future<void> _loadLocalPasskey() async {
    final record = await LocalPasskeyStore.load();
    if (!mounted) return;
    setState(() {
      _localPasskey = record;
      _loadingPasskey = false;
    });
  }

  Future<void> _enablePasskey() async {
    final passwordController = TextEditingController();
    String? password;
    try {
      password = await showAppDialog<String>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Aktifkan PassKey'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'PassKey disimpan hanya di perangkat ini dan diverifikasi dengan sidik jari, Face ID, atau PIN. Masukkan password akun untuk mengaktifkannya.',
                style: TextStyle(fontSize: 13, height: 1.45, color: _slate),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: passwordController,
                obscureText: true,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: 'Password akun',
                  prefixIcon: Icon(Icons.lock_outline),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Batal'),
            ),
            FilledButton(
              onPressed: () =>
                  Navigator.of(dialogContext).pop(passwordController.text),
              child: const Text('Lanjutkan'),
            ),
          ],
        ),
      );
    } finally {
      passwordController.dispose();
    }
    if (password == null || !mounted) return;
    if (password.isEmpty) {
      setState(() => _passkeyError = 'Password akun wajib diisi.');
      return;
    }

    setState(() {
      _passkeyBusy = true;
      _passkeyError = null;
    });

    try {
      await widget.api.verifyPassword(password);
      final verified = await LocalPasskeyAuthenticator.authenticate(
        reason: 'Verifikasi untuk mengaktifkan PassKey di perangkat ini',
      );
      if (!mounted) return;
      if (!verified) {
        setState(() {
          _passkeyError = 'Verifikasi PassKey dibatalkan.';
          _passkeyBusy = false;
        });
        return;
      }

      await LocalPasskeyStore.save(email: _user.email, password: password);
      final record = await LocalPasskeyStore.load();
      if (!mounted) return;
      setState(() {
        _localPasskey = record;
        _passkeyBusy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('PassKey berhasil diaktifkan di perangkat ini.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _passkeyError = error.message;
        _passkeyBusy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _passkeyError = localAuthErrorMessage(
          error,
          'Gagal mengaktifkan PassKey. Coba lagi.',
        );
        _passkeyBusy = false;
      });
    }
  }

  Future<void> _disablePasskey() async {
    final confirmed =
        await showAppDialog<bool>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: const Text('Nonaktifkan PassKey?'),
            content: const Text(
              'PassKey akan dihapus dari perangkat ini. Anda perlu login dengan password untuk masuk kembali setelah logout.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(false),
                child: const Text('Batal'),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFFBE123C),
                ),
                onPressed: () => Navigator.of(dialogContext).pop(true),
                child: const Text('Nonaktifkan'),
              ),
            ],
          ),
        ) ??
        false;
    if (!confirmed || !mounted) return;

    setState(() {
      _passkeyBusy = true;
      _passkeyError = null;
    });

    try {
      await LocalPasskeyAuthenticator.authenticate(
        reason: 'Verifikasi untuk menonaktifkan PassKey',
      );
      await LocalPasskeyStore.clear();
      if (!mounted) return;
      setState(() {
        _localPasskey = null;
        _passkeyBusy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('PassKey dinonaktifkan dari perangkat ini.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _passkeyError = localAuthErrorMessage(
          error,
          'Gagal menonaktifkan PassKey. Coba lagi.',
        );
        _passkeyBusy = false;
      });
    }
  }

  Future<void> _savePassword() async {
    final currentPassword = _currentPasswordController.text;
    final newPassword = _newPasswordController.text;
    final confirmPassword = _confirmPasswordController.text;

    setState(() => _passwordError = null);

    if (currentPassword.isEmpty) {
      setState(() => _passwordError = 'Password saat ini wajib diisi.');
      return;
    }
    if (newPassword.length < 10) {
      setState(() => _passwordError = 'Password baru minimal 10 karakter.');
      return;
    }
    if (newPassword != confirmPassword) {
      setState(() => _passwordError = 'Konfirmasi password baru tidak sama.');
      return;
    }
    if (newPassword == currentPassword) {
      setState(
        () => _passwordError =
            'Password baru harus berbeda dari password saat ini.',
      );
      return;
    }

    setState(() => _savingPassword = true);
    try {
      await widget.api.changePassword(
        currentPassword: currentPassword,
        newPassword: newPassword,
      );
      if (_localPasskey != null) {
        await LocalPasskeyStore.updatePassword(newPassword);
        final refreshedPasskey = await LocalPasskeyStore.load();
        if (mounted) setState(() => _localPasskey = refreshedPasskey);
      }
      if (!mounted) return;
      _currentPasswordController.clear();
      _newPasswordController.clear();
      _confirmPasswordController.clear();
      setState(() => _savingPassword = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Password berhasil diperbarui.'),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _passwordError = error.message;
        _savingPassword = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _passwordError = 'Gagal memperbarui password. Coba lagi.';
        _savingPassword = false;
      });
    }
  }

  String get _initials {
    final parts = _user.name
        .trim()
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .take(2);
    return parts.map((part) => part[0].toUpperCase()).join();
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'approved':
        return 'Approved';
      case 'pending':
        return 'Pending';
      case 'rejected':
        return 'Rejected';
      case 'suspended':
        return 'Suspended';
      default:
        return status;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'Akun & Keamanan',
          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await _refreshUser();
          await _loadLocalPasskey();
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: [
            _buildProfileCard(),
            const SizedBox(height: 12),
            _buildPasskeyCard(),
            const SizedBox(height: 12),
            _buildPasswordCard(),
            const SizedBox(height: 20),
            Center(
              child: Text(
                _versionLabel,
                style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
              ),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Detail Profil',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Container(
                  width: 56,
                  height: 56,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: const Color(0xFFEAF1FF),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Text(
                    _initials.isEmpty ? '?' : _initials,
                    style: const TextStyle(
                      color: _brand,
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _user.name,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        _user.email,
                        style: const TextStyle(fontSize: 13, color: _slate),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            _profileRow('Status akun', _statusLabel(_user.status)),
            _profileRow(
              'Email',
              _user.emailVerified ? 'Terverifikasi' : 'Belum terverifikasi',
            ),
            _profileRow(
              'Nomor WhatsApp',
              _user.phone?.isNotEmpty == true ? _user.phone! : '-',
            ),
            _profileRow(
              'WhatsApp',
              _user.phoneVerified ? 'Terverifikasi' : 'Belum terverifikasi',
            ),
            if (_user.createdAt != null && _user.createdAt!.isNotEmpty)
              _profileRow('Terdaftar sejak', _formatDate(_user.createdAt!)),
          ],
        ),
      ),
    );
  }

  Widget _profileRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 112,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: _slate),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPasskeyCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Row(
              children: [
                Icon(Icons.fingerprint, color: _brand),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Setting PassKey',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            const Text(
              'PassKey disimpan di perangkat ini (Keychain/Keystore), tidak dikirim ke server. Verifikasi memakai sidik jari, Face ID, atau PIN perangkat.',
              style: TextStyle(fontSize: 12, color: _slate, height: 1.5),
            ),
            if (_passkeyError != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFFECDD3)),
                ),
                child: Text(
                  _passkeyError!,
                  style: const TextStyle(
                    color: Color(0xFF9F1239),
                    fontSize: 12,
                    height: 1.4,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 12),
            if (_loadingPasskey)
              const Center(
                child: Padding(
                  padding: EdgeInsets.all(12),
                  child: CircularProgressIndicator(),
                ),
              )
            else if (_localPasskey == null)
              OutlinedButton.icon(
                onPressed: _passkeyBusy ? null : _enablePasskey,
                icon: _passkeyBusy
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.add),
                label: const Text('Aktifkan PassKey'),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(44),
                ),
              )
            else ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFECFDF5),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFA7F3D0)),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.verified_user_outlined,
                      color: Color(0xFF047857),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'PassKey aktif di perangkat ini',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF065F46),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            '${_localPasskey!.email} · Diaktifkan ${_formatDate(_localPasskey!.enabledAt)}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: Color(0xFF047857),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: _passkeyBusy ? null : _disablePasskey,
                icon: _passkeyBusy
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.delete_outline),
                label: const Text('Nonaktifkan PassKey'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: const Color(0xFFBE123C),
                  minimumSize: const Size.fromHeight(44),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPasswordCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Row(
              children: [
                Icon(Icons.lock_outline, color: _brand),
                SizedBox(width: 8),
                Text(
                  'Setting Password',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _currentPasswordController,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Password saat ini',
                prefixIcon: Icon(Icons.lock_outline),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _newPasswordController,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Password baru',
                helperText: 'Minimal 10 karakter',
                prefixIcon: Icon(Icons.password),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _confirmPasswordController,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Konfirmasi password baru',
                prefixIcon: Icon(Icons.password),
              ),
            ),
            if (_passwordError != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFFECDD3)),
                ),
                child: Text(
                  _passwordError!,
                  style: const TextStyle(
                    color: Color(0xFF9F1239),
                    fontSize: 12,
                    height: 1.4,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _savingPassword ? null : _savePassword,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(46),
              ),
              icon: _savingPassword
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  : const Icon(Icons.save_outlined),
              label: Text(_savingPassword ? 'Menyimpan...' : 'Simpan Password'),
            ),
          ],
        ),
      ),
    );
  }

  String _formatDate(String value) {
    final parsed = DateTime.tryParse(value)?.toLocal();
    if (parsed == null) return value;
    String two(int number) => number.toString().padLeft(2, '0');
    return '${two(parsed.day)}/${two(parsed.month)}/${parsed.year}';
  }
}
