import * as THREE from 'three'

export class Screen {
  private film = new THREE.WebGLRenderTarget(1, 1, {
    colorSpace: THREE.SRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
  })
  private projection = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private material = new THREE.ShaderMaterial({
    uniforms: {
      frame: { value: this.film.texture },
      resolution: { value: new THREE.Vector2() },
      rush: { value: 0 },
    },
    vertexShader: `
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      uniform vec2 resolution;
      uniform float rush;
      varying vec2 coords;

      float bayer(vec2 pixel) {
        vec2 bit = mod(floor(pixel), 2.);
        return 2. * bit.x + 3. * bit.y - 4. * bit.x * bit.y;
      }

      void main() {
        vec2 pixel = coords * resolution;
        vec2 uv = (floor(pixel) + .5 + (fract(pixel) - .5) * .36) / resolution;
        vec2 edge = coords * 2. - 1.;
        vec2 split = edge * dot(edge, edge) * (.38 + rush * 1.3) / resolution;
        vec3 color = textureLod(frame, uv, 0.).rgb;
        color.r = textureLod(frame, uv + split, 0.).r;
        color.b = textureLod(frame, uv - split, 0.).b;
        vec3 nearLight = textureLod(frame, coords, 2.3).rgb;
        vec3 farLight = textureLod(frame, coords, 4.25).rgb;
        vec3 glow = nearLight * .25 + farLight * .29;
        color += glow * smoothstep(.028, .33, max(glow.r, max(glow.g, glow.b))) * (1. - color);
        color = color * vec3(1.03, 1.015, 1.04) + vec3(.0018, .0011, .003);
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
        float threshold = (bayer(pixel) * 4. + bayer(pixel * .5) + .5) / 16.;
        vec3 levels = vec3(44., 56., 44.);
        vec3 ink = floor(gl_FragColor.rgb * levels + threshold) / levels;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, ink, .72);
      }`,
    depthTest: false,
    depthWrite: false,
  })
  private screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material)
  private renderer: THREE.WebGLRenderer

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, logarithmicDepthBuffer: true })
  }

  resize(width: number, height: number) {
    const scale = Math.min(devicePixelRatio, 768 / Math.min(width, height), 1536 / Math.max(width, height))
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25))
    this.renderer.setSize(width, height, false)
    this.film.setSize(Math.round(width * scale), Math.round(height * scale))
    this.material.uniforms.resolution.value.set(this.film.width, this.film.height)
  }

  draw(scene: THREE.Scene, camera: THREE.Camera, speed: number) {
    this.material.uniforms.rush.value = speed ** 3
    this.renderer.setRenderTarget(this.film)
    this.renderer.render(scene, camera)
    this.renderer.setRenderTarget(null)
    this.renderer.render(this.screen, this.projection)
  }
}
