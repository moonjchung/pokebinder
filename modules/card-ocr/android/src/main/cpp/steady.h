#pragma once
// Keeps the outline calm: it blends looks together, holds still while the card does, and glides when it has to move.
// Works in screen units (dp) and seconds, and knows nothing about Android, so it can be tested on a computer.
#include <algorithm>
#include <cmath>
#include <cstring>

namespace pb {
class Steady {
 public:
  /** A look at a card. `sure` is set when this exact look was recognised, so the outline goes there without a second opinion. */
  void feed(const float *in, float t, bool sure) {
    float q[8]; std::memcpy(q, in, sizeof q); misses = 0;
    if (!on || (alpha <= .02f && !held(t))) { start(q, t); return; }
    turn(q, est);  // the same corner stays the same corner, so the outline never twists
    float w = width(est), off = far(q, est), mid = std::hypot(cx(q) - cx(est), cy(q) - cy(est)), grown = std::fabs(width(q) / w - 1);
    bool other = off > w * .35f, odd = grown > .055f && mid < w * .05f;
    // Another place, or a sudden change of size on the spot, has to be seen twice: one odd look doesn't pull the outline away
    if (odd || (other && !sure)) {
      bool again = waiting && t - asked < SLOW; if (again) { float p[8]; std::memcpy(p, q, sizeof p); turn(p, ask); again = far(p, ask) < w * (other ? .3f : .05f); }
      std::memcpy(ask, q, sizeof ask); asked = t; waiting = !again; if (!again) { seen = t; return; }
      std::memcpy(est, q, sizeof est);
    } else {
      waiting = false; float f = other ? 1.f : off > w * .035f ? .9f : .2f; for (int i = 0; i < 8; i++) est[i] += (q[i] - est[i]) * f;
    }
    seen = t; float gap = far(est, goal);
    if (gap > std::max(2.5f, w * .018f)) moving = true; else if (gap < w * .006f) moving = false;
    if (moving) std::memcpy(goal, est, sizeof goal);
  }
  /** A look that found no card. */
  void miss() { misses++; }
  /** Moves the drawn outline on to time t. Returns how visible it is, from 0 to 1. */
  float frame(float t, float *out) {
    float dt = std::min(std::max(t - last, 0.f), .05f); last = t; if (!on) return 0;
    const float w = 24; const int N = 4; float h = dt / N;
    for (int k = 0; k < N; k++) for (int i = 0; i < 8; i++) { vel[i] += ((goal[i] - pos[i]) * w * w - 2 * w * vel[i]) * h; pos[i] += vel[i] * h; }
    bool show = held(t); alpha = std::min(1.f, std::max(0.f, alpha + (show ? dt / .10f : -dt / .16f))); if (!show && alpha <= 0) on = false;
    std::memcpy(out, pos, sizeof pos); return alpha;
  }
  /** Whether the next frame would look any different. */
  bool busy() const { if (!on) return false; if (alpha < 1) return true; for (int i = 0; i < 8; i++) if (std::fabs(goal[i] - pos[i]) > .05f || std::fabs(vel[i]) > .5f) return true; return false; }
  bool visible() const { return on; }

 private:
  static constexpr float HOLD = .45f;  // how long a card may go unseen, through glare or blur, before the outline fades
  static constexpr float SLOW = 2.f;   // a slow phone can take a second for one look, so time alone doesn't end it before this
  int misses = 0;
  bool held(float t) const { return t - seen < (misses ? HOLD : SLOW); }
  float est[8]{}, goal[8]{}, pos[8]{}, vel[8]{}, ask[8]{}, seen = -9, last = 0, asked = -9, alpha = 0; bool on = false, moving = false, waiting = false;
  void start(const float *q, float t) { for (int i = 0; i < 8; i++) { est[i] = goal[i] = pos[i] = q[i]; vel[i] = 0; } seen = last = t; alpha = 0; on = true; moving = waiting = false; }
  static float far(const float *a, const float *b) { float m = 0; for (int i = 0; i < 8; i++) m = std::max(m, std::fabs(a[i] - b[i])); return m; }
  static float cx(const float *q) { return (q[0] + q[2] + q[4] + q[6]) / 4; }
  static float cy(const float *q) { return (q[1] + q[3] + q[5] + q[7]) / 4; }
  static float width(const float *q) { return std::max(1.f, (std::hypot(q[2] - q[0], q[3] - q[1]) + std::hypot(q[4] - q[6], q[5] - q[7])) / 2); }
  static void turn(float *q, const float *to) {
    // Compared around their own middles, so that this also holds for a card somewhere else
    float ax = cx(q), ay = cy(q), bx = cx(to), by = cy(to), best = 1e18f; int r = 0;
    for (int k = 0; k < 4; k++) { float s = 0; for (int i = 0; i < 4; i++) { int j = (i + k) % 4; float x = q[2 * j] - ax - to[2 * i] + bx, y = q[2 * j + 1] - ay - to[2 * i + 1] + by; s += x * x + y * y; } if (s < best) { best = s; r = k; } }
    float o[8]; for (int i = 0; i < 4; i++) { int j = (i + r) % 4; o[2 * i] = q[2 * j]; o[2 * i + 1] = q[2 * j + 1]; } std::memcpy(q, o, sizeof o);
  }
};
}  // namespace pb
