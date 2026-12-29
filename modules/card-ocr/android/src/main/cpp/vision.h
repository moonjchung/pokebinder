// Finds a card in a camera frame, straightens it and matches its picture against stored fingerprints.
// No dependencies, so the same code runs on the phone and in the tests (vision/).
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace pb {

struct P { float x, y; };
struct Quad { P p[4]; float score = 0; };  // clockwise from the card's top left

/** A YCbCr image, read upright whatever way the sensor is mounted. */
struct Frame {
  const uint8_t *y, *u, *v;
  int ys, uvs, uvp;    // row stride of y and of u/v, pixel stride of u/v
  int bw, bh, rot;     // buffer size, and clockwise degrees needed to make it upright
  int w() const { return rot % 180 ? bh : bw; }
  int h() const { return rot % 180 ? bw : bh; }
  inline void at(int X, int Y, int &bx, int &by) const {
    switch (rot) {
      case 90: bx = Y; by = bh - 1 - X; break;
      case 180: bx = bw - 1 - X; by = bh - 1 - Y; break;
      case 270: bx = bw - 1 - Y; by = X; break;
      default: bx = X; by = Y;
    }
    bx = std::min(std::max(bx, 0), bw - 1); by = std::min(std::max(by, 0), bh - 1);
  }
  inline int Yat(int X, int Y) const { int a, b; at(X, Y, a, b); return y[b * ys + a]; }
};

struct Homography {
  float m[8];
  // unit square -> quad
  explicit Homography(const Quad &q) {
    const P *p = q.p;
    float dx1 = p[1].x - p[2].x, dx2 = p[3].x - p[2].x, sx = p[0].x - p[1].x + p[2].x - p[3].x;
    float dy1 = p[1].y - p[2].y, dy2 = p[3].y - p[2].y, sy = p[0].y - p[1].y + p[2].y - p[3].y;
    float d = dx1 * dy2 - dx2 * dy1; if (std::fabs(d) < 1e-6f) d = 1e-6f;
    float g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
    m[0] = p[1].x - p[0].x + g * p[1].x; m[1] = p[3].x - p[0].x + h * p[3].x; m[2] = p[0].x;
    m[3] = p[1].y - p[0].y + g * p[1].y; m[4] = p[3].y - p[0].y + h * p[3].y; m[5] = p[0].y; m[6] = g; m[7] = h;
  }
  inline P map(float u, float v) const { float w = m[6] * u + m[7] * v + 1; if (std::fabs(w) < 1e-6f) w = 1e-6f; return {(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w}; }
};

// ---------- fingerprint ----------
constexpr int GX = 16, GY = 22, CX = 8, CY = 10;                 // brightness and colour grids
constexpr int BITS = GX * GY + 2 * CX * CY, WORDS = BITS / 64;   // 512 bits
static_assert(BITS == 512, "fingerprint size");
struct Print { uint64_t b[WORDS]; };
struct Query { uint64_t b[WORDS], m[WORDS]; int n; };

/** The card straightened, with a margin so small alignment errors can be searched cheaply. */
struct Patch {
  static constexpr int W = 144, H = 200; static constexpr float M = 0.07f;
  std::vector<int> sy, su, sv, hot;
  Patch(const Frame &f, const Quad &q) : sy((W + 1) * (H + 1)), su(sy), sv(sy), hot(sy) {
    Homography t(q);
    for (int j = 0; j < H; j++) {
      int ry = 0, ru = 0, rv = 0, rh = 0;
      for (int i = 0; i < W; i++) {
        P p = t.map((i + .5f) / W * (1 + 2 * M) - M, (j + .5f) / H * (1 + 2 * M) - M);
        int a, b; f.at((int)p.x, (int)p.y, a, b);
        int y = f.y[b * f.ys + a], c = (b / 2) * f.uvs + (a / 2) * f.uvp;
        ry += y; ru += f.u[c]; rv += f.v[c]; rh += y >= 250;
        int k = (j + 1) * (W + 1) + i + 1, up = k - W - 1;
        sy[k] = sy[up] + ry; su[k] = su[up] + ru; sv[k] = sv[up] + rv; hot[k] = hot[up] + rh;
      }
    }
  }
  static inline float box(const std::vector<int> &s, int x0, int y0, int x1, int y1) {
    x0 = std::max(x0, 0); y0 = std::max(y0, 0); x1 = std::min(std::max(x1, x0 + 1), W); y1 = std::min(std::max(y1, y0 + 1), H); x0 = std::min(x0, x1 - 1); y0 = std::min(y0, y1 - 1);
    return float(s[y1 * (W + 1) + x1] - s[y0 * (W + 1) + x1] - s[y1 * (W + 1) + x0] + s[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  /** dx, dy and grow are fractions of the card. flip reads it upside down. */
  Query query(float dx, float dy, float gx, float gy, bool flip) const {
    float val[BITS], hotv[BITS]; const float in = 0.02f;  // skip the very edge, where background leaks in
    auto cell = [&](int i, int j, int nx, int ny, const std::vector<int> &s) {
      if (flip) { i = nx - 1 - i; j = ny - 1 - j; }
      auto X = [&](float u) { u = in + u * (1 - 2 * in); u = .5f + (u - .5f) * (1 + gx) + dx; return (int)std::lround((u + M) / (1 + 2 * M) * W); };
      auto Y = [&](float u) { u = in + u * (1 - 2 * in); u = .5f + (u - .5f) * (1 + gy) + dy; return (int)std::lround((u + M) / (1 + 2 * M) * H); };
      return box(s, X((float)i / nx), Y((float)j / ny), X((i + 1.f) / nx), Y((j + 1.f) / ny));
    };
    float g[GY][GX];
    for (int j = 0; j < GY; j++) for (int i = 0; i < GX; i++) { g[j][i] = cell(i, j, GX, GY, sy); hotv[j * GX + i] = cell(i, j, GX, GY, hot); }
    for (int j = 0; j < GY; j++) for (int i = 0; i < GX; i++) {
      float s = 0; int n = 0;
      for (int b = std::max(0, j - 3); b <= std::min(GY - 1, j + 3); b++) for (int a = std::max(0, i - 3); a <= std::min(GX - 1, i + 3); a++) { s += g[b][a]; n++; }
      val[j * GX + i] = g[j][i] - s / n;
    }
    for (int c = 0; c < 2; c++) {
      float t[CX * CY], s = 0; const auto &src = c ? sv : su; int o = GX * GY + c * CX * CY;
      for (int j = 0; j < CY; j++) for (int i = 0; i < CX; i++) { s += t[j * CX + i] = cell(i, j, CX, CY, src); hotv[o + j * CX + i] = cell(i, j, CX, CY, hot); }
      s /= CX * CY;
      for (int k = 0; k < CX * CY; k++) val[o + k] = t[k] - s;
    }
    // Only compare parts that are clear in this frame: not blown out by glare, not on the fence
    Query q; std::memset(&q, 0, sizeof q); q.n = 0;
    int from[4] = {0, GX * GY, GX * GY + CX * CY, BITS};
    for (int k = 0; k < 3; k++) {
      std::vector<float> mag; for (int i = from[k]; i < from[k + 1]; i++) mag.push_back(std::fabs(val[i]));
      size_t cut = mag.size() / 5; std::nth_element(mag.begin(), mag.begin() + cut, mag.end()); float lim = mag[cut];
      for (int i = from[k]; i < from[k + 1]; i++) {
        if (val[i] > 0) q.b[i / 64] |= 1ull << (i % 64);
        if (std::fabs(val[i]) > lim && hotv[i] < .35f) { q.m[i / 64] |= 1ull << (i % 64); q.n++; }
      }
    }
    return q;
  }
};
inline float dist(const Query &q, const Print &p) { int n = 0; for (int i = 0; i < WORDS; i++) n += __builtin_popcountll((q.b[i] ^ p.b[i]) & q.m[i]); return q.n < BITS * 2 / 5 ? 1.f : (float)n / q.n; }

inline Print fingerprint(const Frame &f) {
  Quad q; float w = f.w(), h = f.h(); q.p[0] = {0, 0}; q.p[1] = {w, 0}; q.p[2] = {w, h}; q.p[3] = {0, h};
  Query a = Patch(f, q).query(0, 0, 0, 0, false); Print r; std::memcpy(r.b, a.b, sizeof r.b); return r;
}

// ---------- finding the card ----------
class Finder {
  static constexpr int NT = 180;
  struct Line { float a, r, c, s; int votes; };  // x*c + y*s = r
 public:
  std::vector<Quad> find(const Frame &f, int keep = 12, int detail = 480) {
    int W = f.w(), H = f.h(); float k = (float)std::max(W, H) / detail; if (k < 1) k = 1; int w = W / k, h = H / k;
    std::vector<uint8_t> im(w * h); int st = std::max(1, (int)(k / 2));
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int X = x * k, Y = y * k; im[y * w + x] = (f.Yat(X, Y) + f.Yat(std::min(X + st, W - 1), Y) + f.Yat(X, std::min(Y + st, H - 1)) + f.Yat(std::min(X + st, W - 1), std::min(Y + st, H - 1))) >> 2; }
    std::vector<float> g(w * h), t(w * h);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { auto a = [&](int d) { return (float)im[y * w + std::min(std::max(x + d, 0), w - 1)]; }; t[y * w + x] = (a(-2) + 4 * a(-1) + 6 * a(0) + 4 * a(1) + a(2)) / 16; }
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { auto a = [&](int d) { return t[std::min(std::max(y + d, 0), h - 1) * w + x]; }; g[y * w + x] = (a(-2) + 4 * a(-1) + 6 * a(0) + 4 * a(1) + a(2)) / 16; }
    std::vector<float> mag(w * h, 0), ang(w * h, 0);
    for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) {
      const float *p = &g[y * w + x];
      float dx = p[1 - w] + 2 * p[1] + p[1 + w] - p[-1 - w] - 2 * p[-1] - p[-1 + w], dy = p[w - 1] + 2 * p[w] + p[w + 1] - p[-w - 1] - 2 * p[-w] - p[-w + 1];
      mag[y * w + x] = std::sqrt(dx * dx + dy * dy); ang[y * w + x] = std::atan2(dy, dx);
    }
    // Thin the edges, judging strength against the neighbourhood so weak card borders still count
    std::vector<float> sorted(mag); size_t cut = sorted.size() * 80 / 100; std::nth_element(sorted.begin(), sorted.begin() + cut, sorted.end()); float lim = std::max(9.f, std::min(sorted[cut], 45.f));
    std::vector<uint8_t> ori(w * h, 255); std::vector<int> pts;
    for (int y = 2; y < h - 2; y++) for (int x = 2; x < w - 2; x++) {
      float m = mag[y * w + x]; if (m < lim) continue; float a = ang[y * w + x]; int sx = std::lround(std::cos(a)), sy = std::lround(std::sin(a));
      if (m < mag[(y + sy) * w + x + sx] || m <= mag[(y - sy) * w + x - sx]) continue;
      int d = (int)std::lround(a * 180 / M_PI); d = ((d % 180) + 180) % 180; ori[y * w + x] = d; pts.push_back(y * w + x);
    }
    static float C[NT], S[NT]; static bool init = false; if (!init) { for (int i = 0; i < NT; i++) { C[i] = std::cos(i * M_PI / 180); S[i] = std::sin(i * M_PI / 180); } init = true; }
    int R = std::ceil(std::hypot(w, h)) + 2, NR = 2 * R + 1; std::vector<int> acc(NT * NR, 0);
    for (int i : pts) { int x = i % w, y = i / w; for (int e = -4; e <= 4; e++) { int a = (ori[i] + e + 180) % 180; acc[a * NR + (int)std::lround(x * C[a] + y * S[a]) + R] += 5 - std::abs(e); } }
    std::vector<Line> lines; int need = std::max(60, (int)(std::min(w, h) * .07f * 5));
    struct Peak { int v, a, r; }; std::vector<Peak> pk;
    for (int a = 0; a < NT; a++) for (int r = 1; r < NR - 1; r++) { int v = acc[a * NR + r] * 2 + acc[a * NR + r - 1] + acc[a * NR + r + 1]; if (v >= need * 2) pk.push_back({v, a, r}); }
    std::sort(pk.begin(), pk.end(), [](const Peak &x, const Peak &y) { return x.v > y.v; });
    for (auto &p : pk) {
      if (lines.size() >= 44) break;
      float cx = w / 2.f, cy = h / 2.f, rc = p.r - R - cx * C[p.a] - cy * S[p.a]; bool dup = false;  // compare at the image centre
      for (auto &l : lines) { float da = p.a - l.a, r2 = l.r - cx * l.c - cy * l.s; if (da > 90) { da -= 180; r2 = -r2; } else if (da < -90) { da += 180; r2 = -r2; } if (std::fabs(da) < 5 && std::fabs(rc - r2) < 4.5f) { dup = true; break; } }
      if (!dup) lines.push_back(fit(pts, ori, w, p.a, p.r - R, C, S, p.v));
    }
    std::vector<Quad> qs = quads(lines, ori, w, h);
    std::vector<Quad> out;
    for (auto &q : qs) {
      bool dup = false; for (auto &o : out) { float d = 0; for (int i = 0; i < 4; i++) { float b = 1e9; for (int j = 0; j < 4; j++) b = std::min(b, std::hypot(o.p[j].x - q.p[i].x * k, o.p[j].y - q.p[i].y * k)); d = std::max(d, b); } if (d < 5 * k) { dup = true; break; } }
      if (dup) continue; for (auto &p : q.p) { p.x = (p.x + .5f) * k; p.y = (p.y + .5f) * k; } out.push_back(q); if ((int)out.size() >= keep) break;
    }
    return out;
  }
 private:
  static Line fit(const std::vector<int> &pts, const std::vector<uint8_t> &ori, int w, int a, float r, const float *C, const float *S, int votes) {
    float c = C[a], s = S[a]; double n = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (int i : pts) { int x = i % w, y = i / w; if (std::fabs(x * c + y * s - r) > 2.2f) continue; int d = std::abs(ori[i] - a); if (std::min(d, 180 - d) > 9) continue; n++; mx += x; my += y; xx += (double)x * x; yy += (double)y * y; xy += (double)x * y; }
    if (n >= 8) { mx /= n; my /= n; xx = xx / n - mx * mx; yy = yy / n - my * my; xy = xy / n - mx * my; double t = .5 * std::atan2(2 * xy, xx - yy) + M_PI / 2; float c2 = std::cos(t), s2 = std::sin(t); if (c * c2 + s * s2 < 0) { c2 = -c2; s2 = -s2; } if (c * c2 + s * s2 > .985f) { c = c2; s = s2; r = mx * c + my * s; } }
    float deg = std::atan2(s, c) * 180 / M_PI; if (deg < 0) { deg += 180; c = -c; s = -s; r = -r; } if (deg >= 180) { deg -= 180; c = -c; s = -s; r = -r; }
    return {deg, r, c, s, votes};
  }
  static bool cross(const Line &a, const Line &b, P &o) { float d = a.c * b.s - a.s * b.c; if (std::fabs(d) < .3f) return false; o = {(a.r * b.s - b.r * a.s) / d, (a.c * b.r - b.c * a.r) / d}; return true; }
  static float support(const std::vector<uint8_t> &ori, int w, int h, P a, P b) {
    float dx = b.x - a.x, dy = b.y - a.y, len = std::hypot(dx, dy); if (len < 8) return 0; float nx = -dy / len, ny = dx / len;
    int deg = (int)std::lround(std::atan2(ny, nx) * 180 / M_PI); deg = (deg % 180 + 180) % 180; int n = 28, hit = 0;
    for (int i = 0; i < n; i++) { float t = .06f + .88f * (i + .5f) / n, x = a.x + dx * t, y = a.y + dy * t; for (int e : {0, 1, -1, 2, -2}) { int X = std::lround(x + nx * e), Y = std::lround(y + ny * e); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; int o = ori[Y * w + X]; if (o == 255) continue; int d = std::abs(o - deg); if (std::min(d, 180 - d) <= 16) { hit++; break; } } }
    return (float)hit / n;
  }
  static std::vector<Quad> quads(const std::vector<Line> &L, const std::vector<uint8_t> &ori, int w, int h) {
    struct Pair { int a, b; float ang, gap; }; std::vector<Pair> ps; float cx = w / 2.f, cy = h / 2.f, m = std::min(w, h);
    for (size_t i = 0; i < L.size(); i++) for (size_t j = i + 1; j < L.size(); j++) {
      float d = std::fabs(L[i].a - L[j].a), r1 = L[i].r - cx * L[i].c - cy * L[i].s, r2 = L[j].r - cx * L[j].c - cy * L[j].s; if (d > 90) { d = 180 - d; r2 = -r2; }
      if (d > 21) continue; float gap = std::fabs(r1 - r2); if (gap < m * .13f) continue; ps.push_back({(int)i, (int)j, L[i].a, gap});
    }
    std::vector<Quad> out;
    for (size_t i = 0; i < ps.size(); i++) for (size_t j = i + 1; j < ps.size(); j++) {
      const Pair &A = ps[i], &B = ps[j]; float d = std::fabs(A.ang - B.ang); if (d > 90) d = 180 - d; if (d < 64) continue;
      float ar = A.gap / B.gap; if (ar < 1) ar = 1 / ar; if (ar < 1.08f || ar > 1.95f) continue;
      P c[4]; if (!cross(L[A.a], L[B.a], c[0]) || !cross(L[A.a], L[B.b], c[1]) || !cross(L[A.b], L[B.b], c[2]) || !cross(L[A.b], L[B.a], c[3])) continue;
      bool ok = true; for (auto &p : c) if (p.x < -w * .03f || p.y < -h * .03f || p.x > w * 1.03f || p.y > h * 1.03f) { ok = false; break; } if (!ok) continue;
      float area = 0; for (int k = 0; k < 4; k++) area += c[k].x * c[(k + 1) % 4].y - c[(k + 1) % 4].x * c[k].y; if (area < 0) { std::swap(c[1], c[3]); area = -area; } area /= 2; if (area < w * h * .02f) continue;
      float e[4]; for (int k = 0; k < 4; k++) e[k] = std::hypot(c[(k + 1) % 4].x - c[k].x, c[(k + 1) % 4].y - c[k].y);
      float s1 = e[0] + e[2], s2 = e[1] + e[3], asp = std::min(s1, s2) / std::max(s1, s2); if (asp < .56f || asp > .88f) continue;
      if (std::min(e[0], e[2]) < .66f * std::max(e[0], e[2]) || std::min(e[1], e[3]) < .66f * std::max(e[1], e[3])) continue;
      float sum = 0, low = 1; for (int k = 0; k < 4 && ok; k++) { float v = support(ori, w, h, c[k], c[(k + 1) % 4]); sum += v; low = std::min(low, v); if (v < .3f) ok = false; } if (!ok || sum < 2.3f) continue;
      Quad q; int s = s1 < s2 ? 0 : 1;               // a short side goes on top
      if (c[(s) % 4].y + c[(s + 1) % 4].y > c[(s + 2) % 4].y + c[(s + 3) % 4].y + 1) s += 2;
      for (int k = 0; k < 4; k++) q.p[k] = c[(s + k) % 4];
      q.score = (sum / 4 * .7f + low * .3f) * (1 - std::fabs(asp - .716f) * .9f) * std::pow(area / (w * h), .12f); out.push_back(q);
    }
    std::sort(out.begin(), out.end(), [](const Quad &a, const Quad &b) { return a.score > b.score; }); if (out.size() > 400) out.resize(400);
    return out;
  }
};

// ---------- matching ----------
struct Hit { int i; float d; };
/** quad is the rectangle that was matched. edge is where the card itself ends, which can be a little further out or in. */
struct Result { bool card = false; Quad quad, edge; std::vector<Hit> hits; };

class Matcher {
 public:
  std::vector<Print> prints; std::vector<uint8_t> lang; std::vector<std::string> ids;
  /** File: "PBF1", count, then per card: language byte, ID length byte, ID, 64 bytes. */
  bool load(const uint8_t *d, size_t n) {
    prints.clear(); lang.clear(); ids.clear(); if (n < 8 || std::memcmp(d, "PBF1", 4)) return false; uint32_t c; std::memcpy(&c, d + 4, 4); size_t o = 8;
    for (uint32_t i = 0; i < c; i++) { if (o + 2 > n) return false; uint8_t l = d[o], k = d[o + 1]; o += 2; if (o + k + sizeof(Print) > n) return false; ids.emplace_back((const char *)d + o, k); o += k; Print p; std::memcpy(&p, d + o, sizeof p); o += sizeof p; prints.push_back(p); lang.push_back(l); }
    return true;
  }
  Result scan(const Frame &f, int language) {
    Result r; float best = 1; look(f, finder.find(f), language, r, best);
    // Nothing convincing: look again in finer detail, which finds small and distant cards
    if (best > .2f) look(f, finder.find(f, 14, 800), language, r, best);
    if (!r.hits.empty() && best < .25f) found(f, prints[r.hits[0].i], r.edge);
    return r;
  }
 private:
  Finder finder;
  void look(const Frame &f, const std::vector<Quad> &qs, int language, Result &r, float &best) {
    if (qs.empty()) return; if (!r.card) { r.quad = r.edge = qs[0]; r.card = true; }
    struct C { float d; int i; };
    for (auto &q : qs) {
      if (best < .1f) break;  // already obvious
      Patch p(f, q);
      for (int flip = 0; flip < 2; flip++) {
        // Quick pass over every card with a few alignments, then a fine search on the closest ones
        std::vector<C> top; const int KEEP = 60;
        for (float g : {0.f, -.045f, .04f}) {
          Query a = p.query(0, 0, g, g, flip); if (a.n < BITS * 2 / 5) continue; float worst = top.size() < KEEP ? 1.f : top.back().d;
          std::vector<C> add; for (size_t i = 0; i < prints.size(); i++) if (lang[i] == language) { float d = dist(a, prints[i]); if (d < worst && d < .46f) add.push_back({d, (int)i}); }
          if (add.size() > (size_t)KEEP) { std::nth_element(add.begin(), add.begin() + KEEP, add.end(), less); add.resize(KEEP); }
          for (auto &c : add) { bool have = false; for (auto &t : top) if (t.i == c.i) { t.d = std::min(t.d, c.d); have = true; break; } if (!have) top.push_back(c); }
          std::sort(top.begin(), top.end(), less); if (top.size() > (size_t)KEEP) top.resize(KEEP);
        }
        if (top.empty() || top[0].d > std::min(best + .12f, .42f)) continue;
        for (float gx : {-.06f, -.03f, 0.f, .03f, .06f}) for (float gy : {-.05f, -.025f, 0.f, .025f, .05f}) for (float dx : {-.024f, 0.f, .024f}) for (float dy : {-.018f, 0.f, .018f}) {
          if (std::fabs(gx - gy) > .062f) continue;
          Query a = p.query(dx, dy, gx, gy, flip); for (auto &t : top) t.d = std::min(t.d, dist(a, prints[t.i]));
        }
        std::sort(top.begin(), top.end(), less);
        if (top[0].d < best) { best = top[0].d; r.quad = q; if (flip) { std::swap(r.quad.p[0], r.quad.p[2]); std::swap(r.quad.p[1], r.quad.p[3]); } r.edge = r.quad; r.hits.clear(); for (size_t i = 0; i < top.size() && i < 12; i++) r.hits.push_back({top[i].i, top[i].d}); }
      }
    }
  }
  /**
   * The match tolerates a rectangle that is a little too big, too small or off centre, such as a sleeve or the printed
   * border. The alignments that fit best say by how much, so every one of those rectangles leads to the same card edge.
   */
  void found(const Frame &f, const Print &p, Quad &edge) const {
    auto grow = [](const Quad &on, float dx, float dy, float gx, float gy) { Homography t(on); Quad o = on; float l = .5f - .5f * (1 + gx) + dx, r = .5f + .5f * (1 + gx) + dx, u = .5f - .5f * (1 + gy) + dy, d = .5f + .5f * (1 + gy) + dy; o.p[0] = t.map(l, u); o.p[1] = t.map(r, u); o.p[2] = t.map(r, d); o.p[3] = t.map(l, d); return o; };
    // Width and sideways place first, then height and up-down place. Roughly, then finely from there.
    struct Pass { float step, slide; int n, m; }; float g[2] = {0, 0}, o[2] = {0, 0};
    for (Pass z : {Pass{.03f, .7f, 2, 1}, Pass{.016f, .7f, 2, 1}}) {
      Patch b(f, edge); g[0] = g[1] = o[0] = o[1] = 0;
      for (int k = 0; k < 2; k++) {
        float e[81], lo = 1, sum = 0; int c = 0;
        for (int i = -z.n; i <= z.n; i++) for (int j = -z.m; j <= z.m; j++) { float G = i * z.step, D = j * z.step * z.slide; e[c] = dist(k ? b.query(o[0], D, g[0], G, 0) : b.query(D, 0, G, 0, 0), p); lo = std::min(lo, e[c++]); }
        c = 0; float G = 0, D = 0; for (int i = -z.n; i <= z.n; i++) for (int j = -z.m; j <= z.m; j++) { float w = std::max(0.f, lo + SPAN - e[c++]); w *= w; sum += w; G += w * i * z.step; D += w * j * z.step * z.slide; }
        g[k] = G / sum; o[k] = D / sum;
      }
      edge = grow(edge, o[0], o[1], g[0], g[1]);
    }
  }
  static constexpr float SPAN = .035f;
  template <class T> static bool lessT(const T &a, const T &b) { return a.d < b.d; }
  struct Less { template <class T> bool operator()(const T &a, const T &b) const { return a.d < b.d; } };
  static constexpr Less less{};
};
}  // namespace pb
