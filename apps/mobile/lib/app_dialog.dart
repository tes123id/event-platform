import 'package:material_ui/material_ui.dart';

/// Tracks whether aplikasi sedang di foreground.
///
/// Saat aplikasi masuk background (mis. dibuka app switcher/Recents), dialog
/// disembunyikan sementara agar snapshot Android tidak menampilkan dialog.
class AppVisibility {
  AppVisibility._();

  static final ValueNotifier<bool> foreground = ValueNotifier<bool>(true);
  static bool _installed = false;

  static void install() {
    if (_installed) return;
    _installed = true;
    WidgetsBinding.instance.addObserver(_AppLifecycleObserver());
  }
}

class _AppLifecycleObserver with WidgetsBindingObserver {
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    AppVisibility.foreground.value = state == AppLifecycleState.resumed;
  }
}

/// Dialog yang kontennya disembunyikan saat aplikasi tidak di foreground.
Future<T?> showAppDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
}) {
  return showGeneralDialog<T>(
    context: context,
    barrierDismissible: barrierDismissible,
    barrierLabel: barrierDismissible ? 'Tutup dialog' : null,
    barrierColor: Colors.transparent,
    transitionDuration: Duration.zero,
    transitionBuilder: (_, _, _, child) => child,
    pageBuilder: (dialogContext, animation, secondaryAnimation) {
      return ValueListenableBuilder<bool>(
        valueListenable: AppVisibility.foreground,
        builder: (context, foreground, _) {
          if (!foreground) {
            return const SizedBox.shrink();
          }

          return Stack(
            fit: StackFit.expand,
            children: [
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: barrierDismissible
                    ? () => Navigator.of(dialogContext).pop()
                    : null,
                child: const ColoredBox(color: Color(0x8A000000)),
              ),
              SafeArea(child: builder(dialogContext)),
            ],
          );
        },
      );
    },
  );
}
