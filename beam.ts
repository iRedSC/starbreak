import * as THREE from 'three'

const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 along;
  varying vec3 facing;
  varying vec3 toEye;
  void main() {
    along = uv;
    vec4 seen = modelViewMatrix * vec4(position, 1.);
    facing = normalize(normalMatrix * normal);
    toEye = normalize(-seen.xyz);
    gl_Position = projectionMatrix * seen;
    #include <logdepthbuf_vertex>
  }`

const fragment = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 tint;
  uniform float strength;
  uniform float time;
  uniform float span;
  uniform float flow;
  varying vec2 along;
  varying vec3 facing;
  varying vec3 toEye;
  void main() {
    #include <logdepthbuf_fragment>
    // A soft volume, not a shell: brightest where you look through the most of it, fading to nothing at its outline.
    float through = abs(dot(normalize(facing), normalize(toEye)));
    float body = pow(through, 1.5);
    // Bands of light winding around the beam and travelling back toward where it comes from.
    float far = along.y * span;
    float wind = far * .15 + time * 8. + along.x * 12.566;
    float band = smoothstep(.35, 1., .5 + .5 * sin(wind));
    float shimmer = .88 + .12 * sin(far * .9 - time * 23. + along.x * 31.);
    // Both ends dissolve instead of stopping at a hard edge.
    float ends = smoothstep(0., .035, along.y) * (1. - smoothstep(.8, 1., along.y));
    float light = body * mix(1., .35 + 1.25 * band, flow) * shimmer;
    // A faint bright skin, so the outline still reads against a bright nebula.
    light += flow * .18 * pow(1. - through, 3.);
    gl_FragColor = vec4(mix(tint, vec3(1.), .45 * body * body), strength * ends * light);
  }`

const shapes = {
  /** A straight beam of constant width. */
  shaft: new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5),
  /** A beam that widens from almost nothing at its source to full width at its far end. */
  cone: new THREE.CylinderGeometry(1, .05, 1, 40, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5),
}

/**
 * A beam of light drawn as a soft glowing volume with bands flowing along it, instead of a hard-edged solid.
 * Used for tractor cones, their sighting lasers, and the tethers on captured ships.
 */
export class SoftBeam extends THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  constructor(shape: keyof typeof shapes, color: THREE.ColorRepresentation) {
    super(shapes[shape], new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        tint: { value: new THREE.Color(color) },
        strength: { value: 1 },
        time: { value: 0 },
        span: { value: 1 },
        flow: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }))
    this.frustumCulled = false
  }

  get tint(): THREE.Color { return this.material.uniforms.tint.value }

  /**
   * Stretches the beam from one point to another. `radius` is its width (at the far end, for a cone),
   * `strength` its brightness, and `flow` from 0 to 1 is how strongly bands of light run along it.
   */
  shine(from: THREE.Vector3, to: THREE.Vector3, radius: number, strength: number, flow: number, time: number) {
    const length = from.distanceTo(to)
    this.position.copy(from)
    this.lookAt(to)
    this.scale.set(radius, radius, length)
    const { uniforms } = this.material
    uniforms.strength.value = strength
    uniforms.flow.value = flow
    uniforms.time.value = time
    uniforms.span.value = length
  }
}
