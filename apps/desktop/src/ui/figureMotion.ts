const ns = 'http://www.w3.org/2000/svg'
const passes = ['M.17 -.3Q.25 .5 .13 1.3', 'M.4 1.3Q.32 .6 .43 -.3',
  'M.62 -.3Q.7 .5 .63 1.3', 'M.84 1.3Q.79 .6 .88 -.3']

// Keep the live drawing intact. Only the temporary line copy and paint masks animate.
export function animateFigure(svg: SVGSVGElement): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const groups = Array.from(svg.querySelectorAll<SVGGElement>('[data-wash]'))
  if (document.hidden || motion?.matches || !svg.animate || !groups.length || !svg.id) return () => {}
  const runs: Animation[] = []
  const masks = document.createElementNS(ns, 'defs')
  svg.prepend(masks)
  // Sibling copies inherit the same transforms as the painted shapes, including paged diagrams.
  const sketches = groups.map(group => {
    const sketch = document.createElementNS(ns, 'g')
    sketch.setAttribute('class', 'sketch')
    sketch.setAttribute('aria-hidden', 'true')
    sketch.append(group.cloneNode(true))
    sketch.querySelectorAll('[id], [data-wash]').forEach(node => {
      node.removeAttribute('id')
      node.removeAttribute('data-wash')
    })
    sketch.querySelectorAll('.move-hit, .move-ring, .move-grip, .move-body').forEach(node => node.remove())
    group.before(sketch)
    return sketch
  })

  // WebKit can suspend its animation timeline while a native window is covered.
  // Never depend on a finish event to restore the live, unmasked drawing.
  const deadline = window.setTimeout(finish, 2250)
  function finish() {
    if (!masks.parentNode) return
    window.clearTimeout(deadline)
    document.removeEventListener('visibilitychange', finish)
    motion?.removeEventListener('change', finish)
    for (const run of runs) run.cancel()
    groups.forEach(group => group.removeAttribute('mask'))
    sketches.forEach(sketch => sketch.remove())
    masks.remove()
  }
  try {
    const contours = sketches.flatMap(sketch => [...sketch.querySelectorAll<SVGGeometryElement>('path, rect, circle, ellipse, polygon, polyline, line')])
    contours.forEach((shape, i) => {
      const length = shape.getTotalLength()
      runs.push(shape.animate([
        { strokeDasharray: length, strokeDashoffset: length, opacity: 0 },
        { strokeDasharray: length, strokeDashoffset: 0, opacity: 1 },
      ], { delay: 450 * i / contours.length, duration: Math.min(530, 250 + length), fill: 'backwards' }))
    })
    groups.forEach((group, index) => {
      const mask = document.createElementNS(ns, 'mask')
      mask.id = svg.id + '-wash-' + index
      mask.setAttribute('maskContentUnits', 'objectBoundingBox')
      masks.append(mask)
      group.setAttribute('mask', 'url(#' + mask.id + ')')
      passes.forEach((d, pass) => {
        const stroke = document.createElementNS(ns, 'path')
        stroke.setAttribute('d', d)
        stroke.setAttribute('stroke', 'white')
        stroke.setAttribute('stroke-width', '.49')
        stroke.setAttribute('fill', 'none')
        stroke.setAttribute('pathLength', '1')
        mask.append(stroke)
        runs.push(stroke.animate([{ strokeDasharray: 1, strokeDashoffset: 1 },
          { strokeDasharray: 1, strokeDashoffset: 0 }],
        { duration: 355, delay: 960 + index * 410 / groups.length + pass * 93, fill: 'backwards' }))
      })
    })
    document.addEventListener('visibilitychange', finish)
    motion?.addEventListener('change', finish)
    runs.at(-1)!.onfinish = finish
  } catch {
    // Older webviews can implement animate() without SVG path metrics.
    finish()
  }
  return finish
}
