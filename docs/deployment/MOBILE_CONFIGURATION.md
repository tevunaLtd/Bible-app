# Flutter production configuration

The member application is not part of the cPanel web/API archives. Configure its release API base URL as `https://api.shema.jjmgloballtd.com` (the Flutter client appends `/api`); do not ship `localhost` or a private LAN address.

From `mobile_member_app`:

```bash
flutter analyze
flutter build apk --release --dart-define=SHEMA_API_BASE_URL=https://api.shema.jjmgloballtd.com
flutter build appbundle --release --dart-define=SHEMA_API_BASE_URL=https://api.shema.jjmgloballtd.com
flutter build ipa --release --dart-define=SHEMA_API_BASE_URL=https://api.shema.jjmgloballtd.com
```

Android signing, iOS certificates and provisioning profiles remain on the release machine/CI and are never uploaded to cPanel.
