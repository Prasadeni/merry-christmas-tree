import { useEffect, useMemo, useRef, useState, forwardRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { OrbitControls, Sparkles } from '@react-three/drei'

const GROUPS = {
  Balls: ['🔴', '🟡', '🔵', '🟣', '⚪', '🟢'],
  Candy: ['🍬', '🍭', '🍫', '🍩', '🍪', '🧁'],
  Christmas: ['⭐', '🔔', '🎀', '🎁', '⛄', '🎅', '🦌', '🧦'],
  Love: ['❤️', '💛', '💖', '❄️', '🕯️', '🌸', '🪄', '✨'],
}

// All unique emoji icons in a stable order (used for compact link encoding)
const ALL_ICONS = [...new Set(Object.values(GROUPS).flat())]

// Falling snow: 300 flakes placed at random
const FLAKES = Float32Array.from({ length: 900 }, () => (Math.random() - 0.5) * 10)

// [height, radius, size] of each layer of the tree
const LAYERS = [
  [-0.6, 1.5, 1.4],
  [0.2, 1.2, 1.3],
  [0.95, 0.9, 1.2],
]

function Ornament({ position, icon }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    ctx.font = '96px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(icon, 64, 70)
    const result = new CanvasTexture(canvas)
    result.colorSpace = SRGBColorSpace
    return result
  }, [icon])

  return (
    <sprite position={position} scale={0.36}>
      <spriteMaterial map={texture} alphaTest={0.1} />
    </sprite>
  )
}

// Fairy lights wound around the tree
const LIGHTS = Array.from({ length: 70 }, (_, i) => {
  const y = -1.2 + (i / 70) * 2.6
  const radius = Math.max(
    ...LAYERS.map(([cy, r, h]) => (Math.abs(y - cy) <= h / 2 ? (r * (cy + h / 2 - y)) / h : 0)),
  )
  const angle = i * 0.75
  return [Math.cos(angle) * (radius + 0.03), y, Math.sin(angle) * (radius + 0.03)]
})
const GLOW = ['#ffd166', '#ff3b3b', '#fff3c4', '#4dd2ff']

function FairyLights() {
  const group = useRef()
  useFrame(({ clock }) => {
    group.current.children.forEach((bulb, i) => {
      bulb.scale.setScalar(1 + 0.45 * Math.sin(clock.elapsedTime * 3 + i * 1.7))
    })
  })

  return (
    <group ref={group}>
      {LIGHTS.map((position, i) => (
        <mesh key={i} position={position}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshBasicMaterial color={GLOW[i % GLOW.length]} />
        </mesh>
      ))}
    </group>
  )
}

// Jingle Bells played with bell tones made by the browser: [pitch in Hz, beats]
const E = 659.25, G = 783.99, C = 523.25, D = 587.33, F = 698.46
const TUNE = [
  [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2],
  [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5],
  [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2],
]

function ring(audio, pitch, time) {
  ;[1, 2.76].forEach((overtone, i) => {
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = pitch * overtone
    volume.gain.setValueAtTime(i ? 0.03 : 0.18, time)
    volume.gain.exponentialRampToValueAtTime(0.001, time + 1)
    tone.connect(volume).connect(audio.destination)
    tone.start(time)
    tone.stop(time + 1)
  })
}

function MusicButton() {
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!playing) return
    const audio = new (window.AudioContext || window.webkitAudioContext)()
    let timer
    const play = () => {
      let time = audio.currentTime + 0.1
      TUNE.forEach(([pitch, beats]) => {
        ring(audio, pitch, time)
        time += beats * 0.28
      })
      timer = setTimeout(play, (time - audio.currentTime + 1) * 1000)
    }
    play()
    return () => {
      clearTimeout(timer)
      audio.close()
    }
  }, [playing])

  return (
    <button onClick={() => setPlaying(!playing)}>
      {playing ? '🔕 Stop music' : '🔔 Play music'}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/*  Compact URL encoding (short links)                                 */
/*  Binary layout:                                                     */
/*    [version=1]                                                      */
/*    [nameLen:1][name utf8]                                           */
/*    [msgLen:2 LE][msg utf8]                                          */
/*    [count:2 LE]                                                     */
/*    count × 32 bits: x(9) y(9) z(9) iconIndex(5)                     */
/*  x/y/z are quantized to 0.01 within [-2, 2].                        */
/*  Whole buffer is base64url encoded (URL-safe, no % escapes).        */
/* ------------------------------------------------------------------ */

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

function b64urlEncode(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/')
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : ''
  const bin = atob(s + pad)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

function encodeTree({ n, m, o }) {
  const nameBytes = textEncoder.encode(n || '')
  const msgBytes = textEncoder.encode(m || '')

  const clamp = (v) => Math.min(511, Math.max(0, v))
  const items = (o || []).map(([x, y, z, icon]) => {
    let idx = ALL_ICONS.indexOf(icon)
    if (idx < 0) idx = 0
    return {
      xi: clamp(Math.round((x + 2) * 100)),
      yi: clamp(Math.round((y + 2) * 100)),
      zi: clamp(Math.round((z + 2) * 100)),
      idx,
    }
  })

  // Pack 32 bits per ornament (9+9+9+5) into a bit stream
  const bits = []
  const pushBits = (value, count) => {
    for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1)
  }
  items.forEach(({ xi, yi, zi, idx }) => {
    pushBits(xi, 9)
    pushBits(yi, 9)
    pushBits(zi, 9)
    pushBits(idx, 5)
  })
  const ornamentBytes = new Uint8Array(Math.ceil(bits.length / 8))
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) ornamentBytes[i >> 3] |= 1 << (7 - (i & 7))
  }

  const total =
    1 + 1 + nameBytes.length + 2 + msgBytes.length + 2 + ornamentBytes.length
  const out = new Uint8Array(total)
  let p = 0
  out[p++] = 1 // version
  out[p++] = nameBytes.length
  out.set(nameBytes, p); p += nameBytes.length
  out[p++] = msgBytes.length & 0xff
  out[p++] = (msgBytes.length >> 8) & 0xff
  out.set(msgBytes, p); p += msgBytes.length
  out[p++] = items.length & 0xff
  out[p++] = (items.length >> 8) & 0xff
  out.set(ornamentBytes, p)

  return b64urlEncode(out)
}

function decodeTree(str) {
  try {
    const bytes = b64urlDecode(str)
    let p = 0
    const version = bytes[p++]
    if (version !== 1) return null

    const nameLen = bytes[p++]
    if (p + nameLen > bytes.length) return null
    const n = textDecoder.decode(bytes.subarray(p, p + nameLen))
    p += nameLen

    const msgLen = bytes[p] | (bytes[p + 1] << 8)
    p += 2
    if (p + msgLen > bytes.length) return null
    const m = textDecoder.decode(bytes.subarray(p, p + msgLen))
    p += msgLen

    const count = bytes[p] | (bytes[p + 1] << 8)
    p += 2

    const ornamentBytes = bytes.subarray(p)
    let bitPos = 0
    const readBits = (cnt) => {
      let v = 0
      for (let i = 0; i < cnt; i++) {
        const byteIdx = bitPos >> 3
        const bitIdx = 7 - (bitPos & 7)
        v = (v << 1) | ((ornamentBytes[byteIdx] >> bitIdx) & 1)
        bitPos++
      }
      return v
    }

    const o = []
    for (let i = 0; i < count; i++) {
      const xi = readBits(9)
      const yi = readBits(9)
      const zi = readBits(9)
      const idx = readBits(5)
      o.push([
        +(xi / 100 - 2).toFixed(2),
        +(yi / 100 - 2).toFixed(2),
        +(zi / 100 - 2).toFixed(2),
        ALL_ICONS[idx] || '🎁',
      ])
    }
    return { n, m, o }
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ */
/*  Santa, sleigh, reindeer and gift bags                              */
/* ------------------------------------------------------------------ */

function Sleigh() {
  return (
    <group>
      <mesh position={[0, -0.05, 0]}>
        <boxGeometry args={[1.25, 0.22, 0.68]} />
        <meshStandardMaterial color="#b3122f" roughness={0.55} metalness={0.15} />
      </mesh>

      {[-0.31, 0.31].map((z) => (
        <mesh key={z} position={[0, 0.1, z]}>
          <boxGeometry args={[1.2, 0.16, 0.06]} />
          <meshStandardMaterial color="#8f0f26" roughness={0.6} />
        </mesh>
      ))}

      <mesh position={[-0.58, 0.28, 0]} rotation={[0, 0, 0.3]}>
        <boxGeometry args={[0.12, 0.55, 0.68]} />
        <meshStandardMaterial color="#8f0f26" />
      </mesh>

      <mesh position={[0.64, 0.16, 0]} rotation={[0, 0, -0.6]}>
        <cylinderGeometry args={[0.055, 0.055, 0.38, 8]} />
        <meshStandardMaterial color="#f2d58a" metalness={0.8} roughness={0.25} />
      </mesh>

      {[-0.31, 0.31].map((z) => (
        <group key={z}>
          <mesh position={[0, -0.27, z]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.028, 0.028, 1.55, 8]} />
            <meshStandardMaterial color="#f2d58a" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0.85, -0.16, z]} rotation={[0, 0, -1.0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.42, 8]} />
            <meshStandardMaterial color="#f2d58a" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Santa() {
  return (
    <group position={[-0.08, 0.22, 0]} scale={1.15}>
      <mesh position={[0, 0.28, 0]}>
        <capsuleGeometry args={[0.2, 0.34, 6, 12]} />
        <meshStandardMaterial color="#d90429" roughness={0.65} />
      </mesh>

      <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.21, 0.035, 8, 24]} />
        <meshStandardMaterial color="#111111" />
      </mesh>

      <mesh position={[0.21, 0.2, 0]}>
        <boxGeometry args={[0.06, 0.07, 0.03]} />
        <meshStandardMaterial color="#f2d58a" metalness={0.85} />
      </mesh>

      <mesh position={[0.02, 0.65, 0]}>
        <sphereGeometry args={[0.17, 16, 16]} />
        <meshStandardMaterial color="#f6c9a0" />
      </mesh>

      <mesh position={[0.18, 0.64, 0]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshStandardMaterial color="#e85d5d" />
      </mesh>

      <mesh position={[0.1, 0.5, 0]} scale={[1, 0.9, 1]}>
        <sphereGeometry args={[0.17, 16, 16]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>

      <mesh position={[0.22, 0.58, 0.06]}>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0.22, 0.58, -0.06]}>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

      <mesh position={[0.02, 0.84, 0]} rotation={[0, 0, -0.3]}>
        <coneGeometry args={[0.14, 0.34, 12]} />
        <meshStandardMaterial color="#d90429" />
      </mesh>
      <mesh position={[0.18, 0.98, 0]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

      <mesh position={[0.02, 0.74, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.145, 0.028, 8, 24]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

      <mesh position={[0.22, 0.34, 0.22]} rotation={[0, 0, -0.8]}>
        <capsuleGeometry args={[0.055, 0.26, 4, 8]} />
        <meshStandardMaterial color="#d90429" />
      </mesh>
      <mesh position={[0.22, 0.34, -0.22]} rotation={[0, 0, -0.8]}>
        <capsuleGeometry args={[0.055, 0.26, 4, 8]} />
        <meshStandardMaterial color="#d90429" />
      </mesh>

      <mesh position={[0.39, 0.22, 0.22]}>
        <sphereGeometry args={[0.055, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0.39, 0.22, -0.22]}>
        <sphereGeometry args={[0.055, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

      <mesh position={[0.18, 0.02, 0.12]}>
        <boxGeometry args={[0.16, 0.12, 0.12]} />
        <meshStandardMaterial color="#111111" />
      </mesh>
      <mesh position={[0.18, 0.02, -0.12]}>
        <boxGeometry args={[0.16, 0.12, 0.12]} />
        <meshStandardMaterial color="#111111" />
      </mesh>
    </group>
  )
}

const GiftBag = forwardRef(function GiftBag({ position, color = '#f2d58a' }, ref) {
  return (
    <group ref={ref} position={position}>
      <mesh position={[0, -0.16, 0]}>
        <boxGeometry args={[0.24, 0.28, 0.24]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      <mesh position={[0, -0.16, 0]}>
        <boxGeometry args={[0.26, 0.045, 0.26]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, -0.16, 0]}>
        <boxGeometry args={[0.045, 0.3, 0.26]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[0.055, 8, 8]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={0.5} />
      </mesh>
    </group>
  )
})

const Reindeer = forwardRef(function Reindeer({ position, rudolph = false }, ref) {
  const legs = [
    { x: 0.22, z: 0.14, phase: 0 },
    { x: 0.22, z: -0.14, phase: Math.PI },
    { x: -0.22, z: 0.14, phase: Math.PI },
    { x: -0.22, z: -0.14, phase: 0 },
  ]

  return (
    <group ref={ref} position={position}>
      <mesh position={[0, 0.28, 0]} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.13, 0.45, 4, 10]} />
        <meshStandardMaterial color="#8b5a2b" roughness={0.8} />
      </mesh>
      <mesh position={[0.32, 0.42, 0]} rotation={[0, 0, -0.5]}>
        <cylinderGeometry args={[0.06, 0.08, 0.3, 8]} />
        <meshStandardMaterial color="#8b5a2b" />
      </mesh>
      <mesh position={[0.47, 0.55, 0]}>
        <sphereGeometry args={[0.1, 12, 12]} />
        <meshStandardMaterial color="#8b5a2b" />
      </mesh>
      <mesh position={[0.56, 0.54, 0]}>
        <sphereGeometry args={[0.04, 8, 8]} />
        <meshStandardMaterial
          color={rudolph ? '#ff3b3b' : '#1a1a1a'}
          emissive={rudolph ? '#ff3b3b' : '#000'}
          emissiveIntensity={rudolph ? 1.5 : 0}
        />
      </mesh>

      {[-0.05, 0.05].map((z) => (
        <group key={z} position={[0.45, 0.65, z]}>
          <mesh rotation={[0, 0, -0.3]}>
            <cylinderGeometry args={[0.015, 0.02, 0.25, 6]} />
            <meshStandardMaterial color="#6b4226" />
          </mesh>
          <mesh position={[0.08, 0.14, 0]} rotation={[0, 0, 0.6]}>
            <cylinderGeometry args={[0.012, 0.018, 0.18, 6]} />
            <meshStandardMaterial color="#6b4226" />
          </mesh>
        </group>
      ))}

      {legs.map((leg, i) => (
        <group
          key={i}
          position={[leg.x, 0.26, leg.z]}
          userData={{ leg: true, phase: leg.phase }}
        >
          <mesh position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.035, 0.03, 0.28, 6]} />
            <meshStandardMaterial color="#6b4226" />
          </mesh>
        </group>
      ))}

      <mesh position={[-0.32, 0.35, 0]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
    </group>
  )
})

const REINDEER = [
  { x: 1.75, rudolph: true },
  { x: 2.85, rudolph: false },
]

function SantaSleigh() {
  const group = useRef()
  const bagRefs = useRef([])
  const { size } = useThree()

  const span = size.width < 800 ? 7.6 : 10.2

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const g = group.current
    if (!g) return

    const angle = t * 0.55
    const dir = Math.cos(angle)

    g.position.x = Math.sin(angle) * (span * 0.48)
    g.position.y = 0.35 + Math.cos(angle) * 1.6
    g.position.z = 1.8

    g.scale.x = dir >= 0 ? 0.75 : -0.75
    g.scale.y = 0.75
    g.scale.z = 0.75

    g.rotation.z = -Math.sin(angle) * 0.22
    g.rotation.x = Math.sin(t * 2.4) * 0.05

    g.children.forEach((child) => {
      if (child.userData?.isReindeer) {
        child.children.forEach((part) => {
          if (part.userData?.leg) {
            part.rotation.z =
              Math.sin(t * 9 + child.userData.index * 1.3 + part.userData.phase) * 0.55
          }
        })
      }
    })

    bagRefs.current.forEach((bag, i) => {
      if (bag) bag.rotation.z = Math.sin(t * 4 + i * 1.5) * 0.12
    })
  })

  useEffect(() => {
    if (!group.current) return
    group.current.traverse((obj) => {
      if (obj.isMesh) obj.raycast = () => null
    })
  }, [])

  return (
    <group ref={group} position={[0, 1.95, 1.8]} scale={0.75}>
      <Sleigh />
      <Santa />

      <GiftBag
        position={[0.12, 0.62, 0.42]}
        color="#ff6b6b"
        ref={(el) => (bagRefs.current[0] = el)}
      />
      <GiftBag
        position={[0.15, 0.6, -0.42]}
        color="#f2d58a"
        ref={(el) => (bagRefs.current[1] = el)}
      />
      <GiftBag
        position={[-0.5, 0.46, 0]}
        color="#4dd2ff"
        ref={(el) => (bagRefs.current[2] = el)}
      />

      {REINDEER.map((r, i) => (
        <Reindeer
          key={i}
          position={[r.x, 0, 0]}
          rudolph={r.rudolph}
          ref={(el) => {
            if (el) {
              el.userData.isReindeer = true
              el.userData.index = i
            }
          }}
        />
      ))}

      <mesh position={[1.1, 0.45, 0.12]} rotation={[0, 0, Math.PI / 2 - 0.06]}>
        <cylinderGeometry args={[0.008, 0.008, 1.1, 4]} />
        <meshStandardMaterial color="#6b4226" />
      </mesh>
      <mesh position={[1.1, 0.45, -0.12]} rotation={[0, 0, Math.PI / 2 - 0.06]}>
        <cylinderGeometry args={[0.008, 0.008, 1.1, 4]} />
        <meshStandardMaterial color="#6b4226" />
      </mesh>
    </group>
  )
}

function Snow() {
  const points = useRef()
  useFrame((_, delta) => {
    const position = points.current.geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) - delta * (0.3 + (i % 5) * 0.1)
      position.setY(i, y < -5 ? 5 : y)
    }
    position.needsUpdate = true
  })

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[FLAKES, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#ffffff" size={0.05} transparent opacity={0.8} />
    </points>
  )
}

function Tree({ onHang }) {
  const hang = (e) => {
    e.stopPropagation()
    if (e.delta > 6) return
    const { x, y, z } = e.point
    const length = Math.hypot(x, z) || 1
    onHang([x + (x / length) * 0.15, y, z + (z / length) * 0.15])
  }

  return (
    <group>
      <mesh position={[0, -1.55, 0]}>
        <cylinderGeometry args={[0.25, 0.3, 0.6, 16]} />
        <meshStandardMaterial color="#6b4226" />
      </mesh>
      {LAYERS.map(([y, radius, height]) => (
        <mesh key={y} position={[0, y, 0]} onClick={hang}>
          <coneGeometry args={[radius, height, 48]} />
          <meshStandardMaterial color="#1f6b45" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 1.7, 0]}>
        <octahedronGeometry args={[0.25]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0, -1.95, 0]}>
        <cylinderGeometry args={[1.8, 1.9, 0.2, 48]} />
        <meshStandardMaterial color="#eef4ff" />
      </mesh>
    </group>
  )
}

// Read shared tree from the URL hash. Supports both:
//   - New compact base64url format (short links)
//   - Old percent-encoded JSON format (long links people may have already shared)
function readShared() {
  try {
    const hash = window.location.hash.slice(1)
    if (!hash) return null

    // Old format starts with an encoded or raw `{`
    if (hash.startsWith('%7B') || hash.startsWith('{')) {
      const data = JSON.parse(decodeURIComponent(hash))
      return Array.isArray(data.o) ? data : null
    }

    // New compact format
    const data = decodeTree(hash)
    return data && Array.isArray(data.o) ? data : null
  } catch {
    return null
  }
}

function readDraft() {
  try {
    return JSON.parse(localStorage.getItem('my-tree')) || {}
  } catch {
    return {}
  }
}

export default function App() {
  const [sharedData, setSharedData] = useState(() => readShared())

  const [ornaments, setOrnaments] = useState(() => {
    const start = sharedData || readDraft()
    return (start.o || []).map(([x, y, z, icon]) => ({ position: [x, y, z], icon }))
  })
  const [name, setName] = useState(() => {
    const start = sharedData || readDraft()
    return start.n || ''
  })
  const [message, setMessage] = useState(() => {
    const start = sharedData || readDraft()
    return start.m || ''
  })

  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [group, setGroup] = useState('Candy')
  const [icon, setIcon] = useState('🍭')
  const [spinning, setSpinning] = useState(true)

  const treeData = () => ({
    n: name,
    m: message,
    o: ornaments.map(({ position, icon }) => [...position.map((v) => +v.toFixed(2)), icon]),
  })

  // Keep your own tree safe if the page is refreshed
  useEffect(() => {
    if (!sharedData) {
      localStorage.setItem('my-tree', JSON.stringify(treeData()))
    }
  })

  // "Link copied" toast disappears after a moment
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(t)
  }, [copied])

  const startOwnTree = () => {
    window.history.replaceState(null, '', window.location.pathname)
    localStorage.removeItem('my-tree')
    setSharedData(null)
    setOrnaments([])
    setName('')
    setMessage('')
    setLink('')
    setCopied(false)
  }

  const share = async () => {
    // Compact binary -> base64url -> short link
    const encoded = encodeTree(treeData())
    const url = `${window.location.origin}${window.location.pathname}#${encoded}`
    setLink(url)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'My Christmas tree', url })
      } else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
      }
    } catch {
      // Sharing was cancelled or blocked: the link box below still works
    }
  }

  const hang = (position) =>
    setOrnaments((list) => [...list, { position, icon }])

  return (
    <main>
      <header>
        <h1>Merry Merry Christmas</h1>
        {sharedData ? (
          <>
            <p><strong>{name ? `A Christmas tree from ${name}` : 'A Christmas tree for you'}</strong></p>
            <p className="wish">{message}</p>
          </>
        ) : (
          <p>Tap the tree to hang a decoration. Drag to turn it.</p>
        )}
      </header>

      <div className="scene">
        <Canvas camera={{ position: [0, 0.5, 6.5], fov: 45 }}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[3, 5, 4]} intensity={1.8} />
          <directionalLight position={[-4, 2, -3]} intensity={0.8} />
          <Tree onHang={sharedData ? () => {} : hang} />
          <SantaSleigh />
          {ornaments.map((item, i) => (
            <Ornament key={i} {...item} />
          ))}
          <FairyLights />
          <Snow />
          <Sparkles count={70} scale={[4.5, 4.5, 4.5]} size={7} speed={0.8} color="#ffd166" />
          <Sparkles count={40} scale={[6, 5, 6]} size={6} speed={0.6} color="#ff5a5a" />
          <Sparkles count={60} scale={7} size={3} speed={0.4} />
          <OrbitControls
            enablePan={false}
            minDistance={4}
            maxDistance={9}
            autoRotate={spinning}
            autoRotateSpeed={1}
            onStart={() => setSpinning(false)}
          />
        </Canvas>
      </div>

      <div className="picker">
        <div className="side-top">
          <h2 className="side-title">
            {sharedData ? 'A Tree For You' : 'Decorate Your Tree'}
          </h2>
          <MusicButton />
        </div>

        {sharedData ? (
          <button onClick={startOwnTree}>
            Make your own tree
          </button>
        ) : (
          <>
            <div className="row">
              {Object.keys(GROUPS).map((name) => (
                <button key={name} className={name === group ? 'active' : ''} onClick={() => setGroup(name)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="keys">
              {GROUPS[group].map((item) => (
                <button key={item} className={item === icon ? 'key active' : 'key'} onClick={() => setIcon(item)}>
                  {item}
                </button>
              ))}
            </div>
            <div className="row">
              <button onClick={() => setOrnaments((list) => list.slice(0, -1))}>Undo</button>
              <button onClick={() => setSpinning(!spinning)}>{spinning ? 'Stop' : 'Spin'}</button>
            </div>
            <input value={name} maxLength={30} placeholder="Your name" onChange={(e) => setName(e.target.value)} />
            <textarea value={message} maxLength={150} rows={2} placeholder="Your Christmas message" onChange={(e) => setMessage(e.target.value)} />
            <button className="active" onClick={share}>Share my tree</button>
            {copied && (
              <p className="copied-toast" role="status" aria-live="polite">
                Link copied!
              </p>
            )}
            {link && <input readOnly value={link} aria-label="Your link" onFocus={(e) => e.target.select()} />}
          </>
        )}
      </div>
    </main>
  )
}