// Metres. The horse faces -X. The poll and the nose share this inclined axis.
export const poll = [-1.078, 1.884];
export const face = [-.545, -Math.sqrt(1 - .545 ** 2)];
export function onFace(u, v, z) {
  return [poll[0] + face[0]*u + face[1]*v, poll[1] + face[1]*u - face[0]*v, z];
}
export const limbs = [
  [[-.690,1.205],[-.475,.925],[-.59,.55],[-.585,.195],[-.626,.09]],
  [[ .650,1.375],[ .406,.915],[ .783,.54],[ .733,.195],[ .685,.09]]
];
export const track = [.158,.18];
export const clamp = (x, a=0, b=1) => Math.min(b, Math.max(a, x));
export function smooth(a,b,x) {
  const t = clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}

// Cubic interpolation with a zero tangent at local extrema.
export function profile(rows, u) {
  let i = 0;
  while (i < rows.length - 2 && u > rows[i+1][0]) i++;
  const b = rows[i], c = rows[i+1], a = rows[i-1], d = rows[i+2];
  const w = c[0]-b[0], t = clamp((u-b[0])/w);
  const out = [];
  for (let j = 1; j < b.length; j++) {
    const m = (c[j]-b[j])/w;
    const p = a ? (b[j]-a[j])/(b[0]-a[0]) : m;
    const q = d ? (d[j]-c[j])/(d[0]-c[0]) : m;
    const l = p*m>0 ? 2*p*m/(p+m) : 0;
    const r = q*m>0 ? 2*q*m/(q+m) : 0;
    out.push(b[j] + w*t*(l + t*(3*m-2*l-r + t*(r+l-2*m))));
  }
  return out;
}
