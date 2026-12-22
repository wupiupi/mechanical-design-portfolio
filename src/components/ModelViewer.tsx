import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { RotateCcw, Box, ScanLine, Sun, Palette } from 'lucide-react'

type Props = {
  src: string
  variant?: 'hero' | 'thumbnail' | 'full'
  label: string
}

type SceneHandle = {
  reset: () => void
  update: (wire: boolean, color: string, ortho: boolean, studio: boolean) => void
}

export default function ModelViewer({ src, variant = 'full', label }: Props) {
  const mount = useRef<HTMLDivElement>(null)
  const handle = useRef<SceneHandle | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState(0)
  const [wire, setWire] = useState(false)
  const [ortho, setOrtho] = useState(false)
  const [studio, setStudio] = useState(true)
  const [color, setColor] = useState('#a5b1bf')
  const interactive = variant !== 'thumbnail'

  useEffect(() => {
    const el = mount.current
    if (!el) return
    setStatus('loading')
    setProgress(0)
    let disposed = false
    let frame = 0
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      setStatus('error')
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.9
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const perspective = new THREE.PerspectiveCamera(34, 1, 0.1, 100)
    const orthographic = new THREE.OrthographicCamera(-1.65, 1.65, 1.65, -1.65, 0.1, 100)
    const initial = new THREE.Vector3(2.35, 1.8, 4.4)
    perspective.position.copy(initial)
    orthographic.position.copy(initial)
    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspective
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enabled = interactive
    controls.enableDamping = true
    controls.dampingFactor = 0.09
    controls.minDistance = 2.5
    controls.maxDistance = 20
    controls.minZoom = 0.3
    controls.maxZoom = 5
    controls.target.set(0, 0, 0)
    controls.update()
    controls.saveState()
    const ambient = new THREE.HemisphereLight(0xdce9ff, 0x434956, 0.75)
    scene.add(ambient)
    const key = new THREE.DirectionalLight(0xffffff, 1.8)
    key.position.set(3, 5, 4)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xc4d8ff, 0.7)
    fill.position.set(-4, 1, 2)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xffffff, 1.3)
    rim.position.set(0, -2, -4)
    scene.add(rim)
    let environment: THREE.WebGLRenderTarget | undefined
    let pmrem: THREE.PMREMGenerator | undefined
    try {
      pmrem = new THREE.PMREMGenerator(renderer)
      const room = new RoomEnvironment()
      environment = pmrem.fromScene(room, 0.04)
      room.dispose()
      scene.environment = environment.texture
    } catch { /* Directional lights remain available without the environment map. */ }
    const material = new THREE.MeshStandardMaterial({
      color: '#a5b1bf', metalness: 0.88, roughness: 0.26,
      side: THREE.DoubleSide,
    })
    let geometry: THREE.BufferGeometry | undefined
    let mesh: THREE.Mesh | undefined
    let worker: Worker | undefined
    const draw = () => renderer.render(scene, camera)
    let orthoHalf = 1.65
    const resize = () => {
      const width = Math.max(el.clientWidth, 1)
      const height = Math.max(el.clientHeight, 1)
      const aspect = width / height
      renderer.setSize(width, height)
      perspective.aspect = aspect
      perspective.fov = aspect < 1 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(34 / 2)) / aspect)) : 34
      perspective.updateProjectionMatrix()
      const half = aspect < 1 ? orthoHalf / aspect : orthoHalf
      orthographic.left = -half * aspect
      orthographic.right = half * aspect
      orthographic.top = half
      orthographic.bottom = -half
      orthographic.updateProjectionMatrix()
      scheduleDraw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(src, { signal: controller.signal })
        if (!response.ok) throw new Error('Model unavailable')
        const length = Number(response.headers.get('content-length'))
        let buffer: ArrayBuffer
        if (response.body && length > 0) {
          const reader = response.body.getReader()
          const bytes = new Uint8Array(length)
          let offset = 0
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            bytes.set(value, offset)
            offset += value.length
            if (!disposed) setProgress(Math.round(offset / length * 100))
          }
          buffer = bytes.buffer
        } else buffer = await response.arrayBuffer()
        if (disposed) return
        if (buffer.byteLength > 4 * 1024 * 1024) {
          geometry = await new Promise<THREE.BufferGeometry>((resolve, reject) => {
            worker = new Worker(new URL('./stl.worker.ts', import.meta.url), { type: 'module' })
            worker.onmessage = event => {
              if (event.data.error) { reject(new Error(event.data.error)); return }
              const g = new THREE.BufferGeometry()
              g.setAttribute('position', new THREE.BufferAttribute(event.data.positions, 3))
              g.setAttribute('normal', new THREE.BufferAttribute(event.data.normals, 3))
              resolve(g)
              worker?.terminate()
            }
            worker.onerror = () => reject(new Error('STL parsing failed'))
            worker.postMessage(buffer, [buffer])
          })
        } else geometry = new STLLoader().parse(buffer)
        if (disposed) { geometry.dispose(); return }
        if (!geometry.getAttribute('position')?.count) throw new Error('Empty STL')
        geometry.computeBoundingBox()
        const box = geometry.boundingBox!
        const center = box.getCenter(new THREE.Vector3())
        geometry.translate(-center.x, -center.y, -center.z)
        geometry.computeBoundingSphere()
        const radius = geometry.boundingSphere?.radius || 1
        geometry.scale(1.65 / radius, 1.65 / radius, 1.65 / radius)
        if (geometry.getAttribute('position').count < 150000) {
          const smoothed = toCreasedNormals(geometry, Math.PI / 18)
          if (smoothed !== geometry) geometry.dispose()
          geometry = smoothed
        }
        // Fit the projected geometry to the viewport, including thin or elongated parts.
        const direction = initial.clone().normalize()
        const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize()
        const up = new THREE.Vector3().crossVectors(direction, right).normalize()
        const positions = geometry.getAttribute('position')
        const aspect = Math.max(el.clientWidth, 1) / Math.max(el.clientHeight, 1)
        const tangent = Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2))
        const occupancy = interactive ? 0.84 : 0.76
        const point = new THREE.Vector3()
        let distance = 0
        const step = Math.max(1, Math.floor(positions.count / 12000))
        for (let i = 0; i < positions.count; i += step) {
          point.fromBufferAttribute(positions, i)
          distance = Math.max(distance, point.dot(direction) + Math.max(
            Math.abs(point.dot(up)) / (tangent * occupancy),
            Math.abs(point.dot(right)) / (tangent * perspective.aspect * occupancy),
          ))
        }
        initial.copy(direction.multiplyScalar(Math.max(distance, 2.4)))
        perspective.position.copy(initial)
        orthographic.position.copy(initial)
        orthoHalf = initial.length() * tangent
        resize()
        controls.target.set(0, 0, 0)
        controls.update()
        controls.saveState()
        mesh = new THREE.Mesh(geometry, material)
        scene.add(mesh)
        setStatus('ready')
        scheduleDraw()
      } catch {
        if (!disposed) setStatus('error')
      }
    }
    void load()
    handle.current = {
      reset: () => {
        camera.position.copy(initial)
        camera.zoom = 1
        camera.updateProjectionMatrix()
        controls.target.set(0, 0, 0)
        controls.update()
        scheduleDraw()
      },
      update: (nextWire, nextColor, nextOrtho, nextStudio) => {
        material.wireframe = nextWire
        material.color.set(nextColor)
        scene.environment = nextStudio && environment ? environment.texture : null
        ambient.intensity = nextStudio ? 0.75 : 1.2
        if (nextOrtho !== (camera === orthographic)) {
          const next = nextOrtho ? orthographic : perspective
          next.position.copy(camera.position)
          next.quaternion.copy(camera.quaternion)
          next.zoom = 1
          next.updateProjectionMatrix()
          camera = next
          controls.object = camera
          controls.update()
        }
        scheduleDraw()
      },
    }
    function scheduleDraw() {
      if (!disposed && !frame) frame = requestAnimationFrame(render)
    }
    function render() {
      frame = 0
      if (disposed) return
      controls.update()
      draw()
    }
    controls.addEventListener('change', scheduleDraw)
    scheduleDraw()
    return () => {
      disposed = true
      controller.abort()
      worker?.terminate()
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      geometry?.dispose()
      material.dispose()
      environment?.dispose()
      pmrem?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      handle.current = null
    }
  }, [src, interactive])

  useEffect(() => { handle.current?.update(wire, color, ortho, studio) }, [wire, color, ortho, studio, src])

  return <div className={`model-viewer model-viewer--${variant}`}>
    <div className="canvas-mount" ref={mount} role="img" aria-label={`Интерактивная 3D-модель: ${label}`} />
    {status === 'loading' && <div className="viewer-message"><span className="spinner" /> Загрузка модели{progress > 0 ? ` · ${progress}%` : '…'}</div>}
    {status === 'error' && <div className="viewer-message error">Не удалось загрузить STL-модель или запустить WebGL.</div>}
    {variant === 'full' && <div className="viewer-controls">
      <button onClick={() => handle.current?.reset()} title="Сбросить положение камеры"><RotateCcw size={16}/> Сброс</button>
      <button className={ortho ? 'selected' : ''} onClick={() => setOrtho(!ortho)}><Box size={16}/> {ortho ? 'Ортографическая' : 'Перспектива'}</button>
      <button className={wire ? 'selected' : ''} onClick={() => setWire(!wire)}><ScanLine size={16}/> {wire ? 'Каркас' : 'Сплошной'}</button>
      <label className="color-control"><Palette size={16}/> Цвет <input aria-label="Цвет модели" type="color" value={color} onChange={e => setColor(e.target.value)}/></label>
      <button className={studio ? 'selected' : ''} onClick={() => setStudio(!studio)}><Sun size={16}/> Студия</button>
    </div>}
  </div>
}
