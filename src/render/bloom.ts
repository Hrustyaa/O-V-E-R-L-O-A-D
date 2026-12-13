import {
  WebGLRenderTarget,
  HalfFloatType,
  Vector2,
  ShaderMaterial,
  type WebGLRenderer,
  type Scene,
  type Camera,
} from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

// Resolve the multisampled HDR scene once. Combine its highlights with ACES on
// output instead of blending back into the full-size MSAA target and resolving it again.
export function highlightPass(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 2, resolveDepthBuffer: false })
  const bloom = new UnrealBloomPass(new Vector2(2, 2), 0.19, 0.27, 1.38)
  const {
    renderTargetsHorizontal: h,
    renderTargetsVertical: v,
    renderTargetBright: bright,
    materialHighPassFilter: extract,
    compositeMaterial: combine,
  } = bloom
  for (const surface of [bright, ...h, ...v]) surface.depthBuffer = false
  const output = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { sceneMap: { value: target.texture }, glowMap: { value: h[0].texture } },
    vertexShader: `varying vec2 coord;
      void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 coord;
      uniform sampler2D sceneMap,glowMap;
      void main(){
        gl_FragColor=vec4(texture2D(sceneMap,coord).rgb+texture2D(glowMap,coord).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const quad = new FullScreenQuad(output)
  const x = new Vector2(1, 0),
    y = new Vector2(0, 1)
  function blit(material: ShaderMaterial, to: WebGLRenderTarget | null) {
    renderer.setRenderTarget(to)
    quad.material = material
    quad.render(renderer)
  }
  return {
    size(width: number, height: number) {
      const ratio = Math.min(1.5, renderer.getPixelRatio())
      target.setSize(Math.round(width * ratio), Math.round(height * ratio))
      bloom.setSize(target.width, target.height)
    },
    draw(_dt: number) {
      const reduced = scene.userData.reducedBloom
      extract.uniforms.luminosityThreshold.value = reduced ? 1.72 : 1.38
      extract.uniforms.tDiffuse.value = target.texture
      combine.uniforms.bloomStrength.value = reduced ? 0.1 : 0.19
      combine.uniforms.bloomRadius.value = reduced ? 0.16 : 0.27
      const auto = renderer.info.autoReset
      renderer.info.autoReset = false
      renderer.info.reset()
      try {
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
        blit(extract, bright)
        for (let i = 0; i < bloom.nMips; i++) {
          const pass = bloom.separableBlurMaterials[i]
          pass.uniforms.colorTexture.value = (i ? v[i - 1] : bright).texture
          pass.uniforms.direction.value = x
          blit(pass, h[i])
          pass.uniforms.colorTexture.value = h[i].texture
          pass.uniforms.direction.value = y
          blit(pass, v[i])
        }
        blit(combine, h[0])
        blit(output, null)
      } finally {
        renderer.setRenderTarget(null)
        renderer.info.autoReset = auto
      }
    },
    dispose() {
      target.dispose()
      bloom.materialHighPassFilter.dispose()
      bloom.dispose()
      output.dispose()
      quad.dispose()
    },
  }
}
