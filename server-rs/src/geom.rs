pub type V3 = [f64; 3];
pub type Aabb = [V3; 2];
pub fn add(a: V3, b: V3) -> V3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
pub fn sub(a: V3, b: V3) -> V3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
pub fn scale(a: V3, k: f64) -> V3 { [a[0] * k, a[1] * k, a[2] * k] }
pub fn dot(a: V3, b: V3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn dist(a: V3, b: V3) -> f64 { dot(sub(a, b), sub(a, b)).sqrt() }
pub fn norm(a: V3) -> V3 { let l = dot(a, a).sqrt(); if l < 1e-9 { [0.0, 0.0, 1.0] } else { scale(a, 1.0 / l) } }

// distance along the ray to the box, or None
pub fn ray_box(o: V3, d: V3, b: &Aabb) -> Option<f64> {
    let (mut t0, mut t1) = (0.0_f64, f64::INFINITY);
    for k in 0..3 {
        if d[k].abs() < 1e-12 { if o[k] < b[0][k] || o[k] > b[1][k] { return None; } continue; }
        let (mut a, mut c) = ((b[0][k] - o[k]) / d[k], (b[1][k] - o[k]) / d[k]);
        if a > c { std::mem::swap(&mut a, &mut c); }
        t0 = t0.max(a); t1 = t1.min(c);
        if t0 > t1 { return None; }
    }
    Some(t0)
}
pub fn ray_sphere(o: V3, d: V3, c: V3, r: f64) -> Option<f64> {
    let oc = sub(o, c);
    let (b, cc) = (dot(oc, d), dot(oc, oc) - r * r);
    let disc = b * b - cc;
    if disc < 0.0 { return None; }
    let s = disc.sqrt();
    if -b - s >= 0.0 { Some(-b - s) } else if -b + s >= 0.0 { Some(0.0) } else { None }
}
// vertical capsule from a to b (a.y < b.y), radius r: the side is a cylinder, the ends are spheres
pub fn ray_capsule(o: V3, d: V3, a: V3, b: V3, r: f64) -> Option<f64> {
    let mut best: Option<f64> = None;
    let mut keep = |t: f64| best = Some(best.map_or(t, |x: f64| x.min(t)));
    let (ox, oz) = (o[0] - a[0], o[2] - a[2]);
    let q = d[0] * d[0] + d[2] * d[2];
    if q > 1e-12 {
        let (h, c) = (ox * d[0] + oz * d[2], ox * ox + oz * oz - r * r);
        let disc = h * h - q * c;
        if disc >= 0.0 {
            let t = (-h - disc.sqrt()) / q;
            if t >= 0.0 { let y = o[1] + d[1] * t; if y >= a[1] && y <= b[1] { keep(t); } }
        }
    }
    if let Some(t) = ray_sphere(o, d, a, r) { keep(t); }
    if let Some(t) = ray_sphere(o, d, b, r) { keep(t); }
    best
}
