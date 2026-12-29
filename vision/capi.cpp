#include "../modules/card-ocr/android/src/main/cpp/vision.h"
#include "../modules/card-ocr/android/src/main/cpp/steady.h"
using namespace pb; static Matcher M; static Finder F; static Steady S;
static Frame fr(const uint8_t *y, const uint8_t *u, const uint8_t *v, int w, int h) { return {y, u, v, w, (w + 1) / 2, 1, w, h, 0}; }
extern "C" {
int pb_load(const uint8_t *d, long n) { return M.load(d, n) ? (int)M.prints.size() : -1; }
void pb_print(const uint8_t *y, const uint8_t *u, const uint8_t *v, int w, int h, uint8_t *o) { Print p = fingerprint(fr(y, u, v, w, h)); memcpy(o, &p, sizeof p); }
int pb_scan(const uint8_t *y, const uint8_t *u, const uint8_t *v, int w, int h, int lang, float *quad, int *idx, float *d) { Result r = M.scan(fr(y, u, v, w, h), lang); for (int i = 0; i < 4; i++) { quad[2 * i] = r.quad.p[i].x; quad[2 * i + 1] = r.quad.p[i].y; } for (size_t i = 0; i < r.hits.size(); i++) { idx[i] = r.hits[i].i; d[i] = r.hits[i].d; } return r.card ? (int)r.hits.size() : -1; }
int pb_edge(const uint8_t *y, const uint8_t *u, const uint8_t *v, int w, int h, int lang, float *quad, float *edge, float *d) { Result r = M.scan(fr(y, u, v, w, h), lang); for (int i = 0; i < 4; i++) { quad[2 * i] = r.quad.p[i].x; quad[2 * i + 1] = r.quad.p[i].y; edge[2 * i] = r.edge.p[i].x; edge[2 * i + 1] = r.edge.p[i].y; } *d = r.hits.empty() ? 1 : r.hits[0].d; return r.card ? (int)r.hits.size() : -1; }
void pb_steady_reset() { S = Steady(); }
void pb_steady_feed(const float *q, float t, int sure) { S.feed(q, t, sure); }
void pb_steady_miss() { S.miss(); }
float pb_steady_frame(float t, float *o) { return S.frame(t, o); }
int pb_find(const uint8_t *y, const uint8_t *u, const uint8_t *v, int w, int h, float *o) { auto q = F.find(fr(y, u, v, w, h)); for (size_t k = 0; k < q.size(); k++) for (int i = 0; i < 4; i++) { o[8 * k + 2 * i] = q[k].p[i].x; o[8 * k + 2 * i + 1] = q[k].p[i].y; } return q.size(); }
}
