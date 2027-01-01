// JNI only borrows its inputs for this call. No app state or native pointer outlives it.
#include <jni.h>
#include <stdint.h>
#include <stddef.h>

extern void *ledger_render(void *env, const uint8_t *trunk, size_t trunk_len,
                           const uint8_t *voice, size_t voice_len, const uint16_t *ids,
                           size_t count, uint8_t english);

void *ledger_pcm(JNIEnv *env, const int16_t *samples, size_t count) {
    if (!count || count > 24000 * 30) return NULL;
    jshortArray audio = (*env)->NewShortArray(env, (jsize) count);
    if (audio) (*env)->SetShortArrayRegion(env, audio, 0, (jsize) count, samples);
    return audio;
}

JNIEXPORT jshortArray JNICALL
Java_expo_modules_ledgerspeech_MiliEngine_render(
    JNIEnv *env, jobject self, jobject model, jobject adapter, jshortArray input, jboolean english
) {
    (void) self;
    if (!model || !adapter || !input) return NULL;
    const jsize count = (*env)->GetArrayLength(env, input);
    jshort codes[256];
    if (count < 3 || count > 256) return NULL;
    (*env)->GetShortArrayRegion(env, input, 0, count, codes);
    if ((*env)->ExceptionCheck(env)) return NULL;
    const void *trunk = (*env)->GetDirectBufferAddress(env, model);
    const void *voice = (*env)->GetDirectBufferAddress(env, adapter);
    const jlong weights = (*env)->GetDirectBufferCapacity(env, model);
    const jlong film = (*env)->GetDirectBufferCapacity(env, adapter);
    if (!trunk || !voice || weights != 5067648 || film != 128992) return NULL;
    return (jshortArray) ledger_render(env, trunk, (size_t) weights, voice, (size_t) film,
                                       (uint16_t *) codes, (size_t) count, english);
}
