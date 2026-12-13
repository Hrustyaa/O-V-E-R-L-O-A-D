// Optional non-blocking GPU measurements. Never wait for a query on the render path.
export class GpuTiming {
  private ext
  private active: WebGLQuery | null = null
  private queue: WebGLQuery[] = []
  private count = 0
  readonly samples: number[] = []
  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  }
  begin() {
    const gl = this.gl,
      ext = this.ext
    if (!ext) return
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      this.clear()
      return
    }
    const last = this.queue[0]
    if (last && gl.getQueryParameter(last, gl.QUERY_RESULT_AVAILABLE)) {
      this.samples.push(gl.getQueryParameter(last, gl.QUERY_RESULT) / 1e6)
      if (this.samples.length > 180) this.samples.shift()
      gl.deleteQuery(last)
      this.queue.shift()
    }
    if (this.queue.length < 5 && this.count++ % 4 === 0) {
      this.active = gl.createQuery()
      if (this.active) gl.beginQuery(ext.TIME_ELAPSED_EXT, this.active)
    }
  }
  end() {
    if (this.active && this.ext) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
      this.queue.push(this.active)
      this.active = null
    }
  }
  clear() {
    this.end()
    for (const q of this.queue) this.gl.deleteQuery(q)
    this.queue.length = 0
    this.samples.length = 0
  }
}
