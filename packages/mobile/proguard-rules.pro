# R8 keep rules for release builds (PER-164).
#
# app.config.ts passes this file to expo-build-properties as
# `extraProguardRules`, which appends it to android/app/proguard-rules.pro.
# Expo modules, React Native, Reanimated and SVG ship their own rules. The
# libraries below ship none in their npm package, or are reached by name, so a
# release build can only be trusted with their classes kept. Stream chat
# (`stream-chat`) is JavaScript only, so it has no classes to keep.

# Readable line numbers in crash reports once the mapping file is applied.
-keepattributes SourceFile,LineNumberTable

# RevenueCat. The Amazon store SDK is optional and not bundled.
-keep class com.revenuecat.purchases.** { *; }
-dontwarn com.amazon.**

# Sentry
-keep class io.sentry.** { *; }
-dontwarn io.sentry.**

# Health Connect: the React Native library and the Jetpack client it wraps.
-keep class dev.matinzd.healthconnect.** { *; }
-keep class androidx.health.** { *; }

# Together: nearby, LAN and crypto modules, and the SDKs under them.
-keep class expo.modules.togethernearby.** { *; }
-keep class expo.modules.togetherlan.** { *; }
-keep class expo.modules.togethercrypto.** { *; }
-keep class com.google.android.gms.nearby.** { *; }
-keep class org.bouncycastle.** { *; }
# BouncyCastle's LDAP certificate store uses JNDI, which Android doesn't have.
-dontwarn javax.naming.**

# Push: expo-notifications and the Firebase messaging it registers with.
-keep class expo.modules.notifications.** { *; }
-keep class com.google.firebase.** { *; }
# firebase-messaging 25.0.1 brings in firebase-installations 18.0.0 without
# firebase-common-ktx. Its old Kotlin helper (`InstallationsKt`) still names
# that library's `Firebase` class, and the rule above keeps the helper, so R8
# stops. Nothing calls the helper. Only this class: a missing class anywhere
# else in Firebase should still fail the build.
-dontwarn com.google.firebase.ktx.Firebase
