# ML Kit discovers registrars from manifest metadata. Bundled OCR also crosses JNI.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_** { *; }
-keep class com.google.android.gms.dynamite.descriptors.** { *; }
-keep class com.google.android.gms.vision.** { *; }
-keep class com.google.android.libraries.vision.** { *; }
-keep class com.google.android.libraries.micore.** { *; }
