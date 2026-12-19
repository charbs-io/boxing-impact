export class Binary {
  private at = 0;
  private data: ArrayBuffer;
  constructor(data: ArrayBuffer) {
    this.data = data;
  }
  uint(n: number) {
    const r = new Uint32Array(this.data, this.at, n);
    this.at += 4 * n;
    return r;
  }
  f(n: number) {
    const r = new Float32Array(this.data, this.at, n);
    this.at += 4 * n;
    return r;
  }
  u(n: number) {
    const r = new Uint16Array(this.data, this.at, n);
    this.at += 2 * n;
    return r;
  }
}
export function readFace(data: ArrayBuffer) {
  const b = new Binary(data);
  const [count, nq] = b.uint(2);
  const skin = b.f(count * 7),
    quads = b.u(nq * 4);
  function dental() {
    const [nv, nt] = b.uint(2);
    const vertices = b.f(nv * 3),
      indices = b.u(nt * 3);
    if (nt % 2) b.u(1);
    return { vertices, indices };
  }
  return { count, skin, quads, upper: dental(), lower: dental() };
}
export function readVolume(data: ArrayBuffer) {
  const b = new Binary(data);
  const [count, surface, nt, na] = b.uint(4);
  return {
    count,
    surface,
    points: b.f(count * 5),
    weights: b.f(na * 8),
    tets: b.u(nt * 4),
    bind: b.u(na * 8),
    active: b.u(na),
    source: b.u(surface),
  };
}
export type Face = ReturnType<typeof readFace>;
export type Volume = ReturnType<typeof readVolume>;
export async function unpack(url: string) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw Error("Missing mesh data");
  return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
