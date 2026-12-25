import 'package:material_ui/material_ui.dart';

import '../api_client.dart';
import '../app_version.dart';
import '../local_passkey.dart';
import '../models.dart';
import 'home_shell.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _loading = false;
  bool _passkeyLoading = false;
  bool _obscurePassword = true;
  String? _error;
  String _versionLabel = '';

  @override
  void initState() {
    super.initState();
    _loadVersion();
  }

  Future<void> _loadVersion() async {
    final label = await loadAppVersionLabel();
    if (!mounted) return;
    setState(() => _versionLabel = label);
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final user = await widget.api.login(
        email: _emailController.text,
        password: _passwordController.text,
      );

      await LocalPasskeyStore.syncAfterPasswordLogin(
        email: _emailController.text,
        password: _passwordController.text,
      );

      if (!mounted) return;
      if (!user.isApproved) {
        setState(() {
          _error =
              'Akun Anda berstatus ${user.status}. Hubungi admin platform untuk persetujuan.';
          _loading = false;
        });
        return;
      }

      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => HomeShell(api: widget.api, user: user),
        ),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error =
            'Tidak dapat terhubung ke server. Periksa URL API dan koneksi.';
        _loading = false;
      });
    }
  }

  Future<void> _loginWithPasskey() async {
    setState(() {
      _passkeyLoading = true;
      _error = null;
    });

    try {
      final record = await LocalPasskeyStore.load();
      if (record == null) {
        if (!mounted) return;
        setState(() {
          _error = 'PassKey belum aktif di perangkat ini. Masuk dengan password, lalu buka Akun → Setting PassKey.';
          _passkeyLoading = false;
        });
        return;
      }

      final verified = await LocalPasskeyAuthenticator.authenticate(
        reason: 'Verifikasi PassKey untuk masuk ke Event 123',
      );
      if (!mounted) return;
      if (!verified) {
        setState(() {
          _error = 'Verifikasi PassKey dibatalkan.';
          _passkeyLoading = false;
        });
        return;
      }

      AuthUser user;
      try {
        user = await widget.api.login(
          email: record.email,
          password: record.password,
        );
      } on ApiException catch (error) {
        if (!mounted) return;
        if (error.status == 401) {
          await LocalPasskeyStore.clear();
          if (!mounted) return;
          setState(() {
            _error = 'Password akun sudah berubah. Silakan masuk dengan password lalu aktifkan ulang PassKey.';
            _passkeyLoading = false;
          });
          return;
        }
        setState(() {
          _error = error.message;
          _passkeyLoading = false;
        });
        return;
      }

      if (!mounted) return;
      if (!user.isApproved) {
        setState(() {
          _error =
              'Akun Anda berstatus ${user.status}. Hubungi admin platform untuk persetujuan.';
          _passkeyLoading = false;
        });
        return;
      }

      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => HomeShell(api: widget.api, user: user),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = localAuthErrorMessage(
          error,
          'Login dengan PassKey gagal. Silakan coba lagi.',
        );
        _passkeyLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Image.asset(
                      'assets/branding/logo.png',
                      height: 48,
                      fit: BoxFit.contain,
                      semanticLabel: 'Event 123',
                    ),
                  ),
                  const SizedBox(height: 12),
                  /* Text(
                    'Event 123',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.5,
                    ),
                  ),
                  const SizedBox(height: 6), */
                  Text(
                    'Masuk dengan akun operator untuk melakukan check-in peserta.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: const Color(0xFF64748B),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          TextField(
                            controller: _emailController,
                            keyboardType: TextInputType.emailAddress,
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(
                              labelText: 'Email',
                              hintText: 'operator@organisasi.id',
                              prefixIcon: Icon(Icons.mail_outline),
                            ),
                          ),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _passwordController,
                            obscureText: _obscurePassword,
                            textInputAction: TextInputAction.done,
                            onSubmitted: (_) {
                              if (!_loading) _login();
                            },
                            decoration: InputDecoration(
                              labelText: 'Password',
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                onPressed: () => setState(
                                  () => _obscurePassword = !_obscurePassword,
                                ),
                                icon: Icon(
                                  _obscurePassword
                                      ? Icons.visibility_outlined
                                      : Icons.visibility_off_outlined,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),
                          FilledButton.icon(
                            onPressed: _loading || _passkeyLoading
                                ? null
                                : _login,
                            icon: _loading
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Icon(Icons.login),
                            label: Text(_loading ? 'Memeriksa...' : 'Masuk'),
                            style: FilledButton.styleFrom(
                              minimumSize: const Size.fromHeight(48),
                            ),
                          ),
                          const SizedBox(height: 10),
                          OutlinedButton.icon(
                            onPressed: _loading || _passkeyLoading
                                ? null
                                : _loginWithPasskey,
                            icon: _passkeyLoading
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  )
                                : const Icon(Icons.fingerprint),
                            label: Text(
                              _passkeyLoading
                                  ? 'Memeriksa passkey...'
                                  : 'Masuk dengan Passkey',
                            ),
                            style: OutlinedButton.styleFrom(
                              minimumSize: const Size.fromHeight(48),
                            ),
                          ),
                          if (_error != null) ...[
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFFF1F2),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: const Color(0xFFFECDD3),
                                ),
                              ),
                              child: Text(
                                _error!,
                                style: const TextStyle(
                                  color: Color(0xFF9F1239),
                                  fontSize: 13,
                                  height: 1.4,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Center(
                    child: Text(
                      _versionLabel,
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFF94A3B8),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
