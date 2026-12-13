import { WebGLRenderTarget, HalfFloatType, Vector2, type WebGLRenderer, type Scene, type Camera } from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

// Keep the HDR highlights of lamps, hot metal and impacts. Composite before the ACES transform.
export function highlightPass(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 2 })
  const pipeline = new EffectComposer(renderer, target)
  pipeline.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.19, 0.27, 1.38)
  pipeline.addPass(bloom)
  pipeline.addPass(new OutputPass())
  return {
    size(width: number, height: number) {
      pipeline.setPixelRatio(Math.min(1.5, renderer.getPixelRatio()))
      pipeline.setSize(width, height)
    },
    draw(dt: number) {
      // The composer survives scene changes, including a return to the garage.
      const reduced = scene.userData.reducedBloom
      bloom.strength = reduced ? 0.1 : 0.19
      bloom.radius = reduced ? 0.16 : 0.27
      bloom.threshold = reduced ? 1.72 : 1.38
      const auto = renderer.info.autoReset
      renderer.info.autoReset = false
      renderer.info.reset()
      try {
        pipeline.render(dt)
      } finally {
        renderer.info.autoReset = auto
      }
    },
    dispose() {
      for (const pass of pipeline.passes) pass.dispose()
      pipeline.dispose()
    },
  }
}
