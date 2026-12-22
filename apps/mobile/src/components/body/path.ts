// ART'ın SVG alt kümesi. Eğrileri viewBox biriminde yaklaşık 0,1 hata ile örnekle.
export type Box = [left: number, top: number, right: number, bottom: number];
type EdgeList = number[];

export function flatten(d: string): EdgeList {
  const edges: number[] = [];
  let x = 0, y = 0, startX = 0, startY = 0, i = 0, command = "";
  function line(u: number, v: number) {
    if (x !== u || y !== v) edges.push(x, y, u, v);
    x = u;
    y = v;
  }
  function cubic(a: number, b: number, c: number, e: number, u: number, v: number) {
    const ox = x, oy = y;
    const curvature = Math.max(Math.hypot(ox - 2*a + c, oy - 2*b + e), Math.hypot(a - 2*c + u, b - 2*e + v));
    const n = Math.ceil(Math.sqrt(7.5 * curvature));
    for (let k = 1; k < n; k++) {
      const t = k / n, s = 1 - t;
      line(s*s*s*ox + 3*s*s*t*a + 3*s*t*t*c + t*t*t*u,
           s*s*s*oy + 3*s*s*t*b + 3*s*t*t*e + t*t*t*v);
    }
    line(u, v);
  }

  // SVG endpoint → center dönüşümü, döndürülmüş elipsin birim çemberinde.
  function arc(rx: number, ry: number, angle: number, large: number, sweep: number, u: number, v: number) {
    if (!rx || !ry || (x === u && y === v)) return line(u, v);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let dx = ((x-u)*cos + (y-v)*sin) / (2*rx);
    let dy = ((y-v)*cos - (x-u)*sin) / (2*ry);
    const scale = Math.max(1, Math.hypot(dx, dy));
    dx /= scale;
    dy /= scale;
    rx *= scale;
    ry *= scale;
    const h = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, 1/(dx*dx + dy*dy) - 1));
    const cx = h*dy, cy = -h*dx;
    const midX = (x+u)/2, midY = (y+v)/2;
    const start = Math.atan2(dy-cy, dx-cx);
    let delta = Math.atan2(-dy-cy, -dx-cx) - start;
    if (sweep && delta < 0) delta += 2*Math.PI;
    if (!sweep && delta > 0) delta -= 2*Math.PI;
    const n = Math.ceil(Math.abs(delta) * Math.sqrt(Math.max(rx, ry) / 0.8));
    for (let k = 1; k < n; k++) {
      const t = start + delta*k/n;
      const a = rx*(cx + Math.cos(t)), b = ry*(cy + Math.sin(t));
      line(midX + a*cos - b*sin, midY + a*sin + b*cos);
    }
    line(u, v);
  }

  const skip = () => { while (d[i] === "," || d.charCodeAt(i) <= 32) i++; };
  // Yay bayrakları ve sonraki koordinat bitişik olabilir (ör. 012.89).
  function read(flag = false) {
    skip();
    const start = i;
    if (flag) {
      if (d[i] !== "0" && d[i] !== "1") throw Error("SVG arc flag");
      return Number(d[i++]);
    }
    if (d[i] === "-" || d[i] === "+") i++;
    const digits = () => { while (d.charCodeAt(i) >= 48 && d.charCodeAt(i) <= 57) i++; };
    digits();
    if (d[i] === ".") { i++; digits(); }
    if (d[i] === "e" || d[i] === "E") {
      i++;
      if (d[i] === "-" || d[i] === "+") i++;
      digits();
    }
    const value = Number(d.slice(start, i));
    if (start === i || !Number.isFinite(value)) throw Error("SVG coordinate at " + start);
    return value;
  }
  while (i < d.length) {
    skip();
    if (i === d.length) break;
    if (/[a-z]/i.test(d[i])) command = d[i++];
    const op = command.toUpperCase(), relative = op !== command;
    const dx = relative ? x : 0, dy = relative ? y : 0;
    switch (op) {
      case "M":
        line(startX, startY);
        x = startX = dx + read();
        y = startY = dy + read();
        command = relative ? "l" : "L";
        break;
      case "Z": line(startX, startY); command = ""; break;
      case "L": line(dx + read(), dy + read()); break;
      case "H": line(dx + read(), y); break;
      case "V": line(x, dy + read()); break;
      case "C": cubic(dx+read(), dy+read(), dx+read(), dy+read(), dx+read(), dy+read()); break;
      case "Q": {
        const a = dx+read(), b = dy+read(), u = dx+read(), v = dy+read();
        cubic((x+2*a)/3, (y+2*b)/3, (u+2*a)/3, (v+2*b)/3, u, v);
        break;
      }
      case "A":
        arc(Math.abs(read()), Math.abs(read()), read()*Math.PI/180, read(true), read(true), dx+read(), dy+read());
        break;
      default: throw Error("SVG command at " + i);
    }
  }
  line(startX, startY);
  return edges;
}

export function bounds(d: string): Box {
  const edges = flatten(d);
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (let i = 0; i < edges.length; i += 2) {
    l = Math.min(l, edges[i]);
    t = Math.min(t, edges[i+1]);
    r = Math.max(r, edges[i]);
    b = Math.max(b, edges[i+1]);
  }
  return [l, t, r, b];
}

// Yalnız sabit ART yolları için, ilk kutu isabetinde çöz. SVG varsayılanı nonzero.
const cache = new Map<string, EdgeList>();
export function inFill(d: string, x: number, y: number) {
  let edges = cache.get(d);
  if (!edges) {
    edges = flatten(d);
    cache.set(d, edges);
  }
  let winding = 0;
  for (let i = 0; i < edges.length; i += 4) {
    const a = edges[i+1], b = edges[i+3];
    if ((a > y) === (b > y)) continue;
    const left = edges[i];
    if (x < left + (y-a)*(edges[i+2]-left)/(b-a)) winding += b > a ? 1 : -1;
  }
  return winding !== 0;
}
