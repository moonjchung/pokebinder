#include <jni.h>
#include "steady.h"
#include "vision.h"
using namespace pb;
static Matcher matcher;
static Frame frame(JNIEnv *e, jobject y, jobject u, jobject v, jint ys, jint uvs, jint uvp, jint w, jint h, jint rot) {
  auto a = [&](jobject b) { return (const uint8_t *)e->GetDirectBufferAddress(b); };
  return {a(y), a(u), a(v), ys, uvs, uvp, w, h, rot};
}
#define FN(r, n) extern "C" JNIEXPORT r JNICALL Java_expo_modules_cardocr_Vision_##n
FN(jint, load)(JNIEnv *e, jobject, jbyteArray b) {
  jsize n = e->GetArrayLength(b); std::vector<uint8_t> d(n); e->GetByteArrayRegion(b, 0, n, (jbyte *)d.data());
  return matcher.load(d.data(), n) ? (jint)matcher.prints.size() : -1;
}
/** Returns the number of close matches, or -1 when no card shape is in view. Corners are in upright pixels:
 * eight numbers for the matched rectangle, then eight for the edge of the card. */
FN(jint, scan)(JNIEnv *e, jobject, jobject y, jobject u, jobject v, jint ys, jint uvs, jint uvp, jint w, jint h, jint rot, jint lang, jfloatArray quad, jobjectArray ids, jfloatArray d) {
  Result r = matcher.scan(frame(e, y, u, v, ys, uvs, uvp, w, h, rot), lang); if (!r.card) return -1;
  jfloat q[16]; for (int i = 0; i < 4; i++) { q[2 * i] = r.quad.p[i].x; q[2 * i + 1] = r.quad.p[i].y; q[8 + 2 * i] = r.edge.p[i].x; q[9 + 2 * i] = r.edge.p[i].y; } e->SetFloatArrayRegion(quad, 0, 16, q);
  int n = std::min<int>(r.hits.size(), e->GetArrayLength(ids));
  for (int i = 0; i < n; i++) { jfloat x = r.hits[i].d; e->SetFloatArrayRegion(d, i, 1, &x); jstring s = e->NewStringUTF(matcher.ids[r.hits[i].i].c_str()); e->SetObjectArrayElement(ids, i, s); e->DeleteLocalRef(s); }
  return n;
}
/** Straightens the area inside the corners into grey ARGB pixels, for reading text. */
FN(void, crop)(JNIEnv *e, jobject, jobject y, jobject u, jobject v, jint ys, jint uvs, jint uvp, jint w, jint h, jint rot, jfloatArray quad, jint W, jint H, jintArray out) {
  Frame f = frame(e, y, u, v, ys, uvs, uvp, w, h, rot); jfloat c[8]; e->GetFloatArrayRegion(quad, 0, 8, c); Quad q; for (int i = 0; i < 4; i++) q.p[i] = {c[2 * i], c[2 * i + 1]};
  Homography t(q); std::vector<jint> o(W * H);
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) {
    P p = t.map((i + .5f) / W, (j + .5f) / H); float X = p.x - .5f, Y = p.y - .5f; int a = std::floor(X), b = std::floor(Y); float s = X - a, r = Y - b;
    int g = (f.Yat(a, b) * (1 - s) + f.Yat(a + 1, b) * s) * (1 - r) + (f.Yat(a, b + 1) * (1 - s) + f.Yat(a + 1, b + 1) * s) * r; o[j * W + i] = (jint)(0xFF000000u | g << 16 | g << 8 | g);
  }
  e->SetIntArrayRegion(out, 0, W * H, o.data());
}

// The drawn outline. There is one camera view, and it calls these under its own lock.
static Steady outline;
FN(void, steadyReset)(JNIEnv *, jobject) { outline = Steady(); }
FN(void, steadyFeed)(JNIEnv *e, jobject, jfloatArray q, jfloat t, jboolean sure) { jfloat c[8]; e->GetFloatArrayRegion(q, 0, 8, c); outline.feed(c, t, sure); }
FN(void, steadyMiss)(JNIEnv *, jobject) { outline.miss(); }
/** Moves the outline on to time t and returns how visible it is. */
FN(jfloat, steadyFrame)(JNIEnv *e, jobject, jfloat t, jfloatArray q) { jfloat c[8] = {0}; float a = outline.frame(t, c); e->SetFloatArrayRegion(q, 0, 8, c); return a; }
FN(jboolean, steadyBusy)(JNIEnv *, jobject) { return outline.busy(); }
