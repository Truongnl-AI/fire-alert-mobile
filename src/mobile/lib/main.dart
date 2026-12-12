import 'dart:async';

import 'package:flutter/material.dart';

import 'models/fam_models.dart';
import 'screens/alert_history_screen.dart';
import 'screens/alert_readiness_screen.dart';
import 'screens/emergency_alert_screen.dart';
import 'screens/home_status_screen.dart';
import 'screens/login_screen.dart';
import 'screens/onboarding_disclaimer_screen.dart';
import 'screens/profile_settings_screen.dart';
import 'services/api_client.dart';
import 'services/push_service.dart';
import 'state/app_state.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final apiClient = FamApiClient();
  final pushService = PushService(apiClient: apiClient);
  final appState = FamAppState(
    apiClient: apiClient,
    pushService: pushService,
  );

  await appState.bootstrap();
  runApp(FireAlertMobileApp(appState: appState));
}

class FamRoutes {
  static const onboarding = '/onboarding';
  static const login = '/login';
  static const readiness = '/readiness';
  static const home = '/home';
  static const emergencyAlert = '/emergency-alert';
  static const history = '/history';
  static const profile = '/profile';
}

class FireAlertMobileApp extends StatefulWidget {
  const FireAlertMobileApp({
    super.key,
    required this.appState,
  });

  final FamAppState appState;

  @override
  State<FireAlertMobileApp> createState() => _FireAlertMobileAppState();
}

class _FireAlertMobileAppState extends State<FireAlertMobileApp> {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  StreamSubscription<EmergencyAlertPayload>? _pushSub;

  @override
  void initState() {
    super.initState();
    _pushSub = widget.appState.pushService.onAlertOpen.listen(_openEmergencyAlert);
  }

  void _openEmergencyAlert(EmergencyAlertPayload payload) {
    final nav = _navigatorKey.currentState;
    if (nav == null) return;
    nav.pushNamed(FamRoutes.emergencyAlert, arguments: payload);
  }

  @override
  void dispose() {
    _pushSub?.cancel();
    super.dispose();
  }

  String _resolveInitialRoute() {
    if (!widget.appState.disclaimerAccepted) {
      return FamRoutes.onboarding;
    }
    if (!widget.appState.isLoggedIn) {
      return FamRoutes.login;
    }
    return FamRoutes.home;
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Fire Alert Mobile (FAM)',
      debugShowCheckedModeBanner: false,
      navigatorKey: _navigatorKey,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFB91C1C),
          brightness: Brightness.light,
        ),
        appBarTheme: const AppBarTheme(
          centerTitle: false,
          elevation: 0,
        ),
      ),
      initialRoute: _resolveInitialRoute(),
      onGenerateRoute: (settings) {
        switch (settings.name) {
          case FamRoutes.onboarding:
            return MaterialPageRoute<void>(
              builder: (_) => OnboardingDisclaimerScreen(
                appState: widget.appState,
              ),
            );
          case FamRoutes.login:
            return MaterialPageRoute<void>(
              builder: (_) => LoginScreen(appState: widget.appState),
            );
          case FamRoutes.readiness:
            return MaterialPageRoute<void>(
              builder: (_) => AlertReadinessScreen(appState: widget.appState),
            );
          case FamRoutes.home:
            return MaterialPageRoute<void>(
              builder: (_) => HomeStatusScreen(appState: widget.appState),
            );
          case FamRoutes.emergencyAlert:
            final payload = settings.arguments as EmergencyAlertPayload;
            return MaterialPageRoute<void>(
              builder: (_) => EmergencyAlertScreen(
                appState: widget.appState,
                initialPayload: payload,
              ),
            );
          case FamRoutes.history:
            return MaterialPageRoute<void>(
              builder: (_) => AlertHistoryScreen(appState: widget.appState),
            );
          case FamRoutes.profile:
            return MaterialPageRoute<void>(
              builder: (_) => ProfileSettingsScreen(appState: widget.appState),
            );
          default:
            return MaterialPageRoute<void>(
              builder: (_) => LoginScreen(appState: widget.appState),
            );
        }
      },
    );
  }
}
