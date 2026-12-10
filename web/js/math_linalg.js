/**
 * Zero-dependency dense Float64 linear algebra & real-matrix QR eigenvalue solver
 * for real-time in-browser Jacobian linearization, 2x2 dq impedance frequency sweeps,
 * and closed-loop s-plane pole calculation (n <= 16).
 */

(function (global) {
  "use strict";

  /**
   * Solve A * x = b for n x n real matrix A (row-major Float64Array) using
   * Gaussian elimination with partial pivoting. Returns Float64Array or null.
   */
  function solveReal(A_in, b_in, n) {
    const A = new Float64Array(A_in);
    const b = new Float64Array(b_in);
    for (let k = 0; k < n; k++) {
      let maxRow = k;
      let maxVal = Math.abs(A[k * n + k]);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs(A[i * n + k]);
        if (v > maxVal) {
          maxVal = v;
          maxRow = i;
        }
      }
      if (maxVal < 1e-13) return null;
      if (maxRow !== k) {
        for (let j = k; j < n; j++) {
          const tmp = A[k * n + j];
          A[k * n + j] = A[maxRow * n + j];
          A[maxRow * n + j] = tmp;
        }
        const tb = b[k];
        b[k] = b[maxRow];
        b[maxRow] = tb;
      }
      const pivot = A[k * n + k];
      for (let i = k + 1; i < n; i++) {
        const factor = A[i * n + k] / pivot;
        if (factor === 0) continue;
        A[i * n + k] = 0;
        for (let j = k + 1; j < n; j++) {
          A[i * n + j] -= factor * A[k * n + j];
        }
        b[i] -= factor * b[k];
      }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < n; j++) {
        sum -= A[i * n + j] * x[j];
      }
      x[i] = sum / A[i * n + i];
    }
    return x;
  }

  /**
   * Solve complex linear system (M_re + j M_im) * X = (B_re + j B_im)
   * where M is n x n and B is n x m (m = 2 for dq inputs).
   * Returns { re: Float64Array(n*m), im: Float64Array(n*m) }.
   */
  function solveComplexMulti(M_re_in, M_im_in, B_re_in, B_im_in, n, m) {
    const ar = new Float64Array(M_re_in);
    const ai = new Float64Array(M_im_in);
    const br = new Float64Array(B_re_in);
    const bi = new Float64Array(B_im_in);

    for (let k = 0; k < n; k++) {
      let maxRow = k;
      let maxVal = ar[k * n + k] * ar[k * n + k] + ai[k * n + k] * ai[k * n + k];
      for (let i = k + 1; i < n; i++) {
        const r = ar[i * n + k];
        const im = ai[i * n + k];
        const mag2 = r * r + im * im;
        if (mag2 > maxVal) {
          maxVal = mag2;
          maxRow = i;
        }
      }
      if (maxVal < 1e-26) return null;
      if (maxRow !== k) {
        for (let j = k; j < n; j++) {
          let t = ar[k * n + j]; ar[k * n + j] = ar[maxRow * n + j]; ar[maxRow * n + j] = t;
          t = ai[k * n + j]; ai[k * n + j] = ai[maxRow * n + j]; ai[maxRow * n + j] = t;
        }
        for (let col = 0; col < m; col++) {
          let t = br[k * m + col]; br[k * m + col] = br[maxRow * m + col]; br[maxRow * m + col] = t;
          t = bi[k * m + col]; bi[k * m + col] = bi[maxRow * m + col]; bi[maxRow * m + col] = t;
        }
      }
      const pr = ar[k * n + k];
      const pi = ai[k * n + k];
      const pden = pr * pr + pi * pi;
      for (let i = k + 1; i < n; i++) {
        const xr = ar[i * n + k];
        const xi = ai[i * n + k];
        if (xr === 0 && xi === 0) continue;
        // factor = (xr + j xi) / (pr + j pi)
        const fr = (xr * pr + xi * pi) / pden;
        const fi = (xi * pr - xr * pi) / pden;
        ar[i * n + k] = 0;
        ai[i * n + k] = 0;
        for (let j = k + 1; j < n; j++) {
          const kr = ar[k * n + j];
          const ki = ai[k * n + j];
          ar[i * n + j] -= fr * kr - fi * ki;
          ai[i * n + j] -= fr * ki + fi * kr;
        }
        for (let col = 0; col < m; col++) {
          const bkr = br[k * m + col];
          const bki = bi[k * m + col];
          br[i * m + col] -= fr * bkr - fi * bki;
          bi[i * m + col] -= fr * bki + fi * bkr;
        }
      }
    }

    const xr = new Float64Array(n * m);
    const xi = new Float64Array(n * m);
    for (let i = n - 1; i >= 0; i--) {
      const pr = ar[i * n + i];
      const pi = ai[i * n + i];
      const pden = pr * pr + pi * pi;
      for (let col = 0; col < m; col++) {
        let sr = br[i * m + col];
        let si = bi[i * m + col];
        for (let j = i + 1; j < n; j++) {
          const aij_r = ar[i * n + j];
          const aij_i = ai[i * n + j];
          const xj_r = xr[j * m + col];
          const xj_i = xi[j * m + col];
          sr -= aij_r * xj_r - aij_i * xj_i;
          si -= aij_r * xj_i + aij_i * xj_r;
        }
        xr[i * m + col] = (sr * pr + si * pi) / pden;
        xi[i * m + col] = (si * pr - sr * pi) / pden;
      }
    }
    return { re: xr, im: xi };
  }

  /**
   * Compute all eigenvalues of a real n x n matrix A (row-major Float64Array)
   * using balancing -> Upper Hessenberg reduction -> Francis double-shift QR
   * iteration (standard EISPACK/LAPACK hqr algorithm).
   * Returns Array<{ re: number, im: number }> sorted descending by real part.
   */
  function eigvalsReal(A_in, n) {
    const H = Array.from({ length: n }, (_, i) => {
      const row = new Float64Array(n);
      for (let j = 0; j < n; j++) row[j] = A_in[i * n + j];
      return row;
    });

    // 1. Balance matrix to reduce norm & improve eigenvalue accuracy
    const radix = 2.0;
    const sqrdx = radix * radix;
    let last = false;
    while (!last) {
      last = true;
      for (let i = 0; i < n; i++) {
        let r = 0.0;
        let c = 0.0;
        for (let j = 0; j < n; j++) {
          if (j !== i) {
            c += Math.abs(H[j][i]);
            r += Math.abs(H[i][j]);
          }
        }
        if (c > 0 && r > 0) {
          let g = r / radix;
          let f = 1.0;
          const s = c + r;
          while (c < g) {
            f *= radix;
            c *= sqrdx;
          }
          g = r * radix;
          while (c > g) {
            f /= radix;
            c /= sqrdx;
          }
          if ((c + r) / f < 0.95 * s) {
            last = false;
            g = 1.0 / f;
            for (let j = 0; j < n; j++) H[i][j] *= g;
            for (let j = 0; j < n; j++) H[j][i] *= f;
          }
        }
      }
    }

    // 2. Reduction to Upper Hessenberg form via stabilized elementary transformations
    for (let m = 1; m < n - 1; m++) {
      let x = 0.0;
      let i = m;
      for (let j = m; j < n; j++) {
        if (Math.abs(H[j][m - 1]) > Math.abs(x)) {
          x = H[j][m - 1];
          i = j;
        }
      }
      if (i !== m) {
        for (let j = m - 1; j < n; j++) {
          const t = H[i][j]; H[i][j] = H[m][j]; H[m][j] = t;
        }
        for (let j = 0; j < n; j++) {
          const t = H[j][i]; H[j][i] = H[j][m]; H[j][m] = t;
        }
      }
      if (x !== 0.0) {
        for (let j = m + 1; j < n; j++) {
          let y = H[j][m - 1];
          if (y !== 0.0) {
            y /= x;
            H[j][m - 1] = 0.0;
            for (let k = m; k < n; k++) H[j][k] -= y * H[m][k];
            for (let k = 0; k < n; k++) H[k][m] += y * H[k][j];
          }
        }
      }
    }

    // 3. Francis double-shift QR algorithm (hqr)
    let anorm = 0.0;
    for (let i = 0; i < n; i++) {
      for (let j = Math.max(0, i - 1); j < n; j++) {
        anorm += Math.abs(H[i][j]);
      }
    }

    const eigs = [];
    const eps = 2.220446049250313e-16;
    let nn = n - 1;
    let t = 0.0;

    while (nn >= 0) {
      let its = 0;
      let l = nn;
      while (its < 80) {
        // Look for single small sub-diagonal element
        for (l = nn; l >= 1; l--) {
          let s = Math.abs(H[l - 1][l - 1]) + Math.abs(H[l][l]);
          if (s === 0.0) s = anorm;
          if (Math.abs(H[l][l - 1]) <= eps * s) {
            H[l][l - 1] = 0.0;
            break;
          }
        }
        let x = H[nn][nn];
        if (l === nn) {
          // One root found
          eigs.push({ re: x + t, im: 0.0 });
          nn--;
          break;
        }
        let y = H[nn - 1][nn - 1];
        let w = H[nn][nn - 1] * H[nn - 1][nn];
        if (l === nn - 1) {
          // Two roots found (real or complex conjugate pair)
          let p = 0.5 * (y - x);
          let q = p * p + w;
          let z = Math.sqrt(Math.abs(q));
          x += t;
          if (q >= 0.0) {
            z = p + (p >= 0.0 ? z : -z);
            eigs.push({ re: x + z, im: 0.0 });
            eigs.push({ re: z !== 0.0 ? x - w / z : x + z, im: 0.0 });
          } else {
            eigs.push({ re: x + p, im: z });
            eigs.push({ re: x + p, im: -z });
          }
          nn -= 2;
          break;
        }

        // Form shift
        if (its === 10 || its === 20 || its === 40) {
          t += x;
          for (let i = 0; i <= nn; i++) H[i][i] -= x;
          const s = Math.abs(H[nn][nn - 1]) + Math.abs(H[nn - 1][nn - 2]);
          x = 0.75 * s;
          y = x;
          w = -0.4375 * s * s;
        }
        its++;

        // Look for two consecutive small sub-diagonal elements
        let m = nn - 2;
        let p = 0.0, q = 0.0, r = 0.0;
        for (m = nn - 2; m >= l; m--) {
          const z = H[m][m];
          r = x - z;
          const s = y - z;
          p = (r * s - w) / H[m + 1][m] + H[m][m + 1];
          q = H[m + 1][m + 1] - z - r - s;
          r = H[m + 2][m + 1];
          const sc = Math.abs(p) + Math.abs(q) + Math.abs(r);
          p /= sc; q /= sc; r /= sc;
          if (m === l) break;
          const u = Math.abs(H[m][m - 1]) * (Math.abs(q) + Math.abs(r));
          const v = Math.abs(p) * (Math.abs(H[m - 1][m - 1]) + Math.abs(z) + Math.abs(H[m + 1][m + 1]));
          if (u <= eps * v) break;
        }

        for (let i = m + 2; i <= nn; i++) {
          H[i][i - 2] = 0.0;
          if (i !== m + 2) H[i][i - 3] = 0.0;
        }

        // Double QR step on rows l..nn and columns m..nn
        for (let k = m; k <= nn - 1; k++) {
          const notLast = k !== nn - 1;
          if (k !== m) {
            p = H[k][k - 1];
            q = H[k + 1][k - 1];
            r = notLast ? H[k + 2][k - 1] : 0.0;
            const xmag = Math.abs(p) + Math.abs(q) + Math.abs(r);
            if (xmag === 0.0) continue;
            p /= xmag; q /= xmag; r /= xmag;
            x = xmag;
          } else {
            x = 1.0;
          }
          let s = Math.sqrt(p * p + q * q + r * r);
          if (p < 0.0) s = -s;
          if (s !== 0.0) {
            if (k !== m) {
              H[k][k - 1] = -s * x;
            } else if (l !== m) {
              H[k][k - 1] = -H[k][k - 1];
            }
            p += s;
            const xk = p / s;
            const yk = q / s;
            const zk = r / s;
            q /= p;
            r /= p;
            // Row modification
            for (let j = k; j < n; j++) {
              p = H[k][j] + q * H[k + 1][j];
              if (notLast) {
                p += r * H[k + 2][j];
                H[k + 2][j] -= p * zk;
              }
              H[k + 1][j] -= p * yk;
              H[k][j] -= p * xk;
            }
            // Column modification
            const mmin = Math.min(nn, k + 3);
            for (let i = 0; i <= mmin; i++) {
              p = xk * H[i][k] + yk * H[i][k + 1];
              if (notLast) {
                p += zk * H[i][k + 2];
                H[i][k + 2] -= p * r;
              }
              H[i][k + 1] -= p * q;
              H[i][k] -= p;
            }
          }
        }
      }
      if (its >= 80) {
        // Fallback: deflate diagonal entry if convergence stalled
        eigs.push({ re: H[nn][nn] + t, im: 0.0 });
        nn--;
      }
    }

    eigs.sort((a, b) => b.re - a.re);
    return eigs;
  }

  /**
   * Invert a 2x2 complex matrix [[a, b], [c, d]] where each entry is {re, im}.
   */
  function inv2x2Complex(m) {
    const a = m[0], b = m[1], c = m[2], d = m[3];
    const detRe = (a.re * d.re - a.im * d.im) - (b.re * c.re - b.im * c.im);
    const detIm = (a.re * d.im + a.im * d.re) - (b.re * c.im + b.im * c.re);
    const den = detRe * detRe + detIm * detIm + 1e-30;
    const div = (xr, xi) => ({
      re: (xr * detRe + xi * detIm) / den,
      im: (xi * detRe - xr * detIm) / den,
    });
    return [
      div(d.re, d.im),
      div(-b.re, -b.im),
      div(-c.re, -c.im),
      div(a.re, a.im),
    ];
  }

  function mul2x2Complex(A, B) {
    const cmul = (u, v) => ({
      re: u.re * v.re - u.im * v.im,
      im: u.re * v.im + u.im * v.re,
    });
    const cadd = (u, v) => ({ re: u.re + v.re, im: u.im + v.im });
    return [
      cadd(cmul(A[0], B[0]), cmul(A[1], B[2])),
      cadd(cmul(A[0], B[1]), cmul(A[1], B[3])),
      cadd(cmul(A[2], B[0]), cmul(A[3], B[2])),
      cadd(cmul(A[2], B[1]), cmul(A[3], B[3])),
    ];
  }

  function csqrt(re, im) {
    const r = Math.hypot(re, im);
    const u = Math.sqrt(0.5 * (r + re));
    const v = Math.sqrt(0.5 * Math.max(0.0, r - re));
    return { re: u, im: im >= 0 ? v : -v };
  }

  /**
   * Compute normalized modal participation factors p_k = |v_k * w_k| / sum_m |v_m * w_m|
   * for a single eigenvalue lam = { re, im } of real n x n matrix A (row-major Float64Array)
   * using 3 steps of complex shifted inverse iteration on (A - (lam + eps)I) and (A^T - (lam + eps)I).
   */
  function participationForEigenvalue(A_in, n, lam) {
    const shiftRe = lam.re + 1e-5;
    const shiftIm = lam.im + 1e-5;

    const invIter = (transpose) => {
      const Mre = new Float64Array(n * n);
      const Mim = new Float64Array(n * n);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          Mre[i * n + j] = transpose ? A_in[j * n + i] : A_in[i * n + j];
          Mim[i * n + j] = 0.0;
        }
        Mre[i * n + i] -= shiftRe;
        Mim[i * n + i] -= shiftIm;
      }
      // Deterministic non-degenerate initial vector
      let bre = new Float64Array(n);
      let bim = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        bre[i] = Math.cos(1.13 * (i + 1));
        bim[i] = Math.sin(0.79 * (i + 1));
      }
      for (let it = 0; it < 3; it++) {
        const sol = solveComplexMulti(Mre, Mim, bre, bim, n, 1);
        if (!sol) break;
        let norm = 0.0;
        for (let i = 0; i < n; i++) {
          const m = Math.hypot(sol.re[i], sol.im[i]);
          if (m > norm) norm = m;
        }
        if (norm < 1e-18) break;
        for (let i = 0; i < n; i++) {
          bre[i] = sol.re[i] / norm;
          bim[i] = sol.im[i] / norm;
        }
      }
      return { re: bre, im: bim };
    };

    const v = invIter(false); // right eigenvector
    const w = invIter(true);  // left eigenvector (row of W = V^{-1})
    const pf = new Float64Array(n);
    let total = 0.0;
    for (let i = 0; i < n; i++) {
      // |v_i * w_i| = |v_i| * |w_i|
      const mag = Math.hypot(v.re[i], v.im[i]) * Math.hypot(w.re[i], w.im[i]);
      pf[i] = mag;
      total += mag;
    }
    if (total > 1e-15) {
      for (let i = 0; i < n; i++) pf[i] /= total;
    }
    return pf;
  }

  global.LabLinAlg = {
    solveReal,
    solveComplexMulti,
    eigvalsReal,
    inv2x2Complex,
    mul2x2Complex,
    csqrt,
    participationForEigenvalue,
  };
})(typeof window !== "undefined" ? window : globalThis);
