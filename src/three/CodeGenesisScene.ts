import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AGENT_DEFINITIONS,
  type AgentId,
  type AgentTaskRecord,
  type ArchitectureNode,
} from '../codegenesis/types.ts';

export type CameraPreset = 'overview' | 'pipeline' | 'core' | 'agent';

export interface SceneSelectionEvent {
  kind: 'agent' | 'module' | 'core';
  id: string;
  label: string;
}

interface PacketTraveler {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
  agentId: AgentId;
}

interface AgentVisualRig {
  agentId: AgentId;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  rotor: THREE.Object3D;
  statusRingMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  worldPos: THREE.Vector3;
}

interface ModuleVisualRig {
  nodeId: string;
  layer: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  baseAngle: number;
}

const STATUS_COLORS: Record<string, number> = {
  completed: 0x10b981,
  running: 0xf59e0b,
  failed: 0xf43f5e,
  pending: 0x334155,
};

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Mesa/i.test(renderer);
  } catch {
    return false;
  }
}

function createGridFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070D1D';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(6, 182, 212, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.anisotropy = Math.min(maxAnisotropy || 1, 8);
  return tex;
}

function createProceduralSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111C33';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 2;
  for (let y = 16; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
  for (let x = 24; x < size; x += 64) {
    ctx.fillRect(x, 24, 18, 8);
    ctx.fillRect(x + 12, 128, 22, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy || 1, 4);
  return tex;
}

export class CodeGenesisSceneController {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private startTime = performance.now();
  private lastTime = performance.now();
  private rafId = 0;
  private isDisposed = false;
  private isSoftwareGl = false;

  private coreCrystal!: THREE.Mesh;
  private coreInnerRing!: THREE.Mesh;
  private coreOuterRing!: THREE.Mesh;
  private coreHitMesh!: THREE.Mesh;

  private agentRigs = new Map<AgentId, AgentVisualRig>();
  private moduleRigs: ModuleVisualRig[] = [];
  private moduleRoot = new THREE.Group();
  private packets: PacketTraveler[] = [];
  private hitTargets: THREE.Mesh[] = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private hoveredId: string | null = null;
  private selectedId: string | null = null;

  private desiredCamPos = new THREE.Vector3(0, 12.2, 19.5);
  private desiredTarget = new THREE.Vector3(0, 0.8, 0);
  private isTransitioningCamera = false;

  private onSelectCallback?: (selection: SceneSelectionEvent) => void;
  private onHoverCallback?: (label: string | null) => void;
  private disposables: Array<{ dispose: () => void }> = [];
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    callbacks: {
      onSelect?: (selection: SceneSelectionEvent) => void;
      onHover?: (label: string | null) => void;
    }
  ) {
    this.container = container;
    this.onSelectCallback = callbacks.onSelect;
    this.onHoverCallback = callbacks.onHover;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060b18);
    this.scene.fog = new THREE.FogExp2(0x060b18, 0.017);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 160);
    this.camera.position.copy(this.desiredCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    const gl = this.renderer.getContext();
    this.isSoftwareGl = detectSoftwareWebGL(gl);

    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 34;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.target.copy(this.desiredTarget);
    this.controls.addEventListener('start', () => {
      this.isTransitioningCamera = false;
    });

    this.setupLighting();
    this.buildArchitecturalFloor();
    this.buildSynthesisCore();
    this.buildAgentStations();
    this.scene.add(this.moduleRoot);

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.exposeTestHook();
    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x060b18, 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.85);
    keyLight.position.set(12, 20, 14);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 55;
      keyLight.shadow.camera.left = -16;
      keyLight.shadow.camera.right = 16;
      keyLight.shadow.camera.top = 16;
      keyLight.shadow.camera.bottom = -16;
      keyLight.shadow.bias = -0.0004;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x06b6d4, 1.15);
    rimLight.position.set(-14, 9, -12);
    this.scene.add(rimLight);
  }

  private buildArchitecturalFloor(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const gridTex = createGridFloorTexture(maxAniso);
    this.disposables.push(gridTex);

    const floorGeo = new THREE.PlaneGeometry(96, 96);
    const floorMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.72,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);
    this.disposables.push(floorGeo, floorMat);

    // Concentric telemetry rings around the Project Synthesis Core
    for (const r of [4.6, 8.4, 11.4]) {
      const ringGeo = new THREE.RingGeometry(r - 0.04, r + 0.04, 72);
      const ringMat = new THREE.MeshBasicMaterial({
        color: r === 8.4 ? 0x06b6d4 : 0x1e293b,
        transparent: true,
        opacity: r === 8.4 ? 0.45 : 0.65,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      this.scene.add(ring);
      this.disposables.push(ringGeo, ringMat);
    }
  }

  private buildSynthesisCore(): void {
    const coreGroup = new THREE.Group();
    const surfaceTex = createProceduralSurfaceTexture(this.renderer.capabilities.getMaxAnisotropy());
    this.disposables.push(surfaceTex);

    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0x13203b,
      map: surfaceTex,
      roughness: 0.34,
      metalness: 0.82,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({
      color: 0x0c1529,
      roughness: 0.55,
      metalness: 0.6,
    });
    const cyanCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.35,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.28,
      metalness: 0.85,
    });
    this.disposables.push(alloyMat, darkBaseMat, cyanCrystalMat, collarMat);

    // 1. Octagonal lower plinth
    const baseGeo = new THREE.CylinderGeometry(2.55, 2.95, 0.55, 8);
    const baseMesh = new THREE.Mesh(baseGeo, darkBaseMat);
    baseMesh.position.y = 0.275;
    baseMesh.castShadow = !this.isSoftwareGl;
    baseMesh.receiveShadow = !this.isSoftwareGl;
    coreGroup.add(baseMesh);

    // 2. Stepped reactor pedestal
    const midGeo = new THREE.CylinderGeometry(1.75, 2.15, 0.55, 8);
    const midMesh = new THREE.Mesh(midGeo, alloyMat);
    midMesh.position.y = 0.82;
    coreGroup.add(midMesh);

    // 3. Illuminated containment collar
    const collarGeo = new THREE.CylinderGeometry(1.38, 1.38, 0.16, 24);
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.position.y = 1.15;
    coreGroup.add(collarMesh);

    // 4. Floating crystalline core
    const crystalGeo = new THREE.OctahedronGeometry(1.05, 0);
    this.coreCrystal = new THREE.Mesh(crystalGeo, cyanCrystalMat);
    this.coreCrystal.position.y = 2.65;
    this.coreCrystal.castShadow = !this.isSoftwareGl;
    coreGroup.add(this.coreCrystal);

    // 5. Inner gyroscope ring
    const innerGeo = new THREE.TorusGeometry(1.75, 0.055, 12, 48);
    this.coreInnerRing = new THREE.Mesh(innerGeo, collarMat);
    this.coreInnerRing.position.y = 2.65;
    coreGroup.add(this.coreInnerRing);

    // 6. Outer tilted orbital ring
    const outerGeo = new THREE.TorusGeometry(2.22, 0.04, 12, 48);
    this.coreOuterRing = new THREE.Mesh(outerGeo, alloyMat);
    this.coreOuterRing.position.y = 2.65;
    this.coreOuterRing.rotation.x = Math.PI / 3;
    coreGroup.add(this.coreOuterRing);

    // 7. Four architectural support pylons
    const pylonGeo = new THREE.BoxGeometry(0.24, 2.5, 0.24);
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const pylon = new THREE.Mesh(pylonGeo, alloyMat);
      pylon.position.set(Math.cos(angle) * 1.95, 1.85, Math.sin(angle) * 1.95);
      pylon.rotation.y = -angle;
      coreGroup.add(pylon);
    }

    // 8. Invisible raycast hit cylinder
    const hitGeo = new THREE.CylinderGeometry(2.6, 2.6, 4.4, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.coreHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.coreHitMesh.position.y = 2.2;
    this.coreHitMesh.userData = {
      selection: { kind: 'core', id: 'core', label: 'CODEGENESIS Synthesis Core' } satisfies SceneSelectionEvent,
    };
    coreGroup.add(this.coreHitMesh);
    this.hitTargets.push(this.coreHitMesh);

    this.scene.add(coreGroup);
    this.disposables.push(baseGeo, midGeo, collarGeo, crystalGeo, innerGeo, outerGeo, pylonGeo, hitGeo, hitMat);
  }

  private buildAgentStations(): void {
    const ringRadius = 8.4;
    const pedGeo = new THREE.CylinderGeometry(1.15, 1.32, 0.34, 8);
    const chassisGeo = new THREE.BoxGeometry(1.05, 0.88, 1.05);
    const ringGeo = new THREE.TorusGeometry(0.95, 0.05, 10, 32);
    const mastGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.35, 8);
    const hitGeo = new THREE.CylinderGeometry(1.4, 1.4, 3.2, 10);
    const packetGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x0f1a30,
      roughness: 0.42,
      metalness: 0.78,
    });
    this.disposables.push(pedGeo, chassisGeo, ringGeo, mastGeo, hitGeo, packetGeo, hitMat, chassisMat);

    AGENT_DEFINITIONS.forEach((def, index) => {
      const angle = (index / AGENT_DEFINITIONS.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * ringRadius;
      const z = Math.sin(angle) * ringRadius;

      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.lookAt(0, 0, 0);

      const statusRingMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.9,
        roughness: 0.28,
        metalness: 0.55,
      });
      const headMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0e7490,
        emissiveIntensity: 0.7,
        roughness: 0.3,
        metalness: 0.65,
      });
      this.disposables.push(statusRingMat, headMat);

      // 1. Base Pedestal
      const pedestal = new THREE.Mesh(pedGeo, chassisMat);
      pedestal.position.y = 0.17;
      pedestal.castShadow = !this.isSoftwareGl;
      pedestal.receiveShadow = !this.isSoftwareGl;
      group.add(pedestal);

      // 2. Chassis Tower
      const chassis = new THREE.Mesh(chassisGeo, chassisMat);
      chassis.position.y = 0.78;
      chassis.castShadow = !this.isSoftwareGl;
      group.add(chassis);

      // 3. Glowing Status Collar Ring
      const statusRing = new THREE.Mesh(ringGeo, statusRingMat);
      statusRing.rotation.x = Math.PI / 2;
      statusRing.position.y = 0.42;
      group.add(statusRing);

      // 4. Vertical Telemetry Mast
      const mast = new THREE.Mesh(mastGeo, chassisMat);
      mast.position.set(-0.48, 1.35, -0.48);
      group.add(mast);

      // 5. Distinct Agent Sculpture Head Rotor
      const rotor = new THREE.Group();
      rotor.position.y = 1.85;
      let headGeo: THREE.BufferGeometry;
      switch (index % 4) {
        case 0:
          headGeo = new THREE.OctahedronGeometry(0.46, 0);
          break;
        case 1:
          headGeo = new THREE.BoxGeometry(0.68, 0.68, 0.68);
          break;
        case 2:
          headGeo = new THREE.DodecahedronGeometry(0.46, 0);
          break;
        default:
          headGeo = new THREE.TorusKnotGeometry(0.32, 0.1, 48, 8);
          break;
      }
      this.disposables.push(headGeo);
      const headMesh = new THREE.Mesh(headGeo, headMat);
      headMesh.castShadow = !this.isSoftwareGl;
      rotor.add(headMesh);
      group.add(rotor);

      // Invisible raycast collision cylinder
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 1.5;
      hitMesh.userData = {
        selection: {
          kind: 'agent',
          id: def.id,
          label: `${def.stepOrder}. ${def.name}`,
        } satisfies SceneSelectionEvent,
      };
      group.add(hitMesh);
      this.hitTargets.push(hitMesh);

      this.scene.add(group);
      const worldPos = new THREE.Vector3(x, 0, z);
      this.agentRigs.set(def.id, {
        agentId: def.id,
        group,
        hitMesh,
        rotor,
        statusRingMat,
        headMat,
        worldPos,
      });

      // Neural conduit linking station to central Project Core
      const conduitCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x * 0.85, 0.55, z * 0.85),
        new THREE.Vector3(x * 0.52, 1.35, z * 0.52),
        new THREE.Vector3(x * 0.25, 2.25, z * 0.25),
      ]);
      const tubeGeo = new THREE.TubeGeometry(conduitCurve, 24, 0.04, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0x0e7490,
        emissive: 0x083344,
        emissiveIntensity: 0.6,
        roughness: 0.4,
        metalness: 0.5,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      this.scene.add(tubeMesh);
      this.disposables.push(tubeGeo, tubeMat);

      // Animated data packet traveling along this conduit
      const packetMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const packetMesh = new THREE.Mesh(packetGeo, packetMat);
      this.scene.add(packetMesh);
      this.disposables.push(packetMat);
      this.packets.push({
        mesh: packetMesh,
        curve: conduitCurve,
        progress: (index * 0.13) % 1,
        speed: 0.22,
        agentId: def.id,
      });
    });
  }

  public updateProjectState(tasks: AgentTaskRecord[], archNodes: ArchitectureNode[]): void {
    // Update 8 Agent Station visuals from live task statuses
    for (const task of tasks) {
      const rig = this.agentRigs.get(task.agentId);
      if (!rig) continue;
      const hex = STATUS_COLORS[task.status] ?? STATUS_COLORS.pending;
      rig.statusRingMat.color.setHex(hex);
      rig.statusRingMat.emissive.setHex(hex);
      rig.statusRingMat.emissiveIntensity = task.status === 'running' ? 1.8 : task.status === 'completed' ? 0.95 : 0.35;
      rig.headMat.color.setHex(hex);
      rig.headMat.emissive.setHex(hex);
      rig.headMat.emissiveIntensity = task.status === 'running' ? 1.5 : 0.65;

      const packet = this.packets.find((p) => p.agentId === task.agentId);
      if (packet) {
        packet.speed = task.status === 'running' ? 0.72 : task.status === 'completed' ? 0.25 : 0.06;
        (packet.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          task.status === 'running' ? 0xfbbf24 : task.status === 'failed' ? 0xf43f5e : 0x22d3ee
        );
      }
    }

    // Rebuild inner-ring architecture module satellites cleanly if count changed
    if (this.moduleRigs.length !== archNodes.length) {
      for (const m of this.moduleRigs) {
        this.moduleRoot.remove(m.group);
        const hitIdx = this.hitTargets.indexOf(m.hitMesh);
        if (hitIdx !== -1) this.hitTargets.splice(hitIdx, 1);
      }
      this.moduleRigs = [];

      const modBaseGeo = new THREE.BoxGeometry(0.95, 0.32, 0.95);
      const modCoreGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.64, 6);
      const modCapGeo = new THREE.BoxGeometry(0.46, 0.14, 0.46);
      const modHitGeo = new THREE.BoxGeometry(1.2, 1.4, 1.2);
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x162442, roughness: 0.4, metalness: 0.75 });
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      this.disposables.push(modBaseGeo, modCoreGeo, modCapGeo, modHitGeo, bodyMat, hitMat);

      archNodes.forEach((node, idx) => {
        const angle = (idx / Math.max(archNodes.length, 1)) * Math.PI * 2;
        const radius = 4.6;
        const group = new THREE.Group();
        group.position.set(Math.cos(angle) * radius, 0.45, Math.sin(angle) * radius);

        const beaconMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.85,
          roughness: 0.26,
          metalness: 0.5,
        });
        this.disposables.push(beaconMat);

        const base = new THREE.Mesh(modBaseGeo, bodyMat);
        const core = new THREE.Mesh(modCoreGeo, beaconMat);
        core.position.y = 0.45;
        const cap = new THREE.Mesh(modCapGeo, bodyMat);
        cap.position.y = 0.82;

        const hitMesh = new THREE.Mesh(modHitGeo, hitMat);
        hitMesh.position.y = 0.45;
        hitMesh.userData = {
          selection: {
            kind: 'module',
            id: node.id,
            label: `${node.label} (${node.files.length} files)`,
          } satisfies SceneSelectionEvent,
        };

        group.add(base, core, cap, hitMesh);
        this.moduleRoot.add(group);
        this.hitTargets.push(hitMesh);
        this.moduleRigs.push({
          nodeId: node.id,
          layer: node.layer,
          group,
          hitMesh,
          beaconMat,
          baseAngle: angle,
        });
      });
    }
  }

  public setCameraPreset(preset: CameraPreset, focusAgentId?: AgentId): void {
    this.isTransitioningCamera = true;
    if (preset === 'pipeline') {
      this.desiredCamPos.set(0, 21.5, 9.5);
      this.desiredTarget.set(0, 0.5, 0);
    } else if (preset === 'core') {
      this.desiredCamPos.set(5.4, 4.4, 7.0);
      this.desiredTarget.set(0, 1.8, 0);
    } else if (preset === 'agent' && focusAgentId) {
      const rig = this.agentRigs.get(focusAgentId);
      if (rig) {
        const dir = rig.worldPos.clone().normalize();
        this.desiredCamPos.copy(rig.worldPos).addScaledVector(dir, 5.2).add(new THREE.Vector3(0, 3.6, 0));
        this.desiredTarget.copy(rig.worldPos).add(new THREE.Vector3(0, 1.3, 0));
        return;
      }
      this.desiredCamPos.set(0, 12.2, 19.5);
      this.desiredTarget.set(0, 0.8, 0);
    } else {
      this.desiredCamPos.set(0, 12.2, 19.5);
      this.desiredTarget.set(0, 0.8, 0);
    }
  }

  public setSelectedEntity(id: string | null): void {
    this.selectedId = id;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    const onPointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitTargets, false);
      const hitSel = hits[0]?.object?.userData?.selection as SceneSelectionEvent | undefined;

      if (hitSel) {
        if (this.hoveredId !== hitSel.id) {
          this.hoveredId = hitSel.id;
          this.onHoverCallback?.(hitSel.label);
        }
        dom.style.cursor = 'pointer';
      } else {
        if (this.hoveredId !== null) {
          this.hoveredId = null;
          this.onHoverCallback?.(null);
        }
        dom.style.cursor = 'grab';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitTargets, false);
      const hitSel = hits[0]?.object?.userData?.selection as SceneSelectionEvent | undefined;
      if (hitSel) {
        this.selectedId = hitSel.id;
        if (hitSel.kind === 'agent') {
          this.setCameraPreset('agent', hitSel.id as AgentId);
        } else if (hitSel.kind === 'core') {
          this.setCameraPreset('core');
        }
        this.onSelectCallback?.(hitSel);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(this.rafId);
    };

    const onContextRestored = () => {
      this.animate();
    };

    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('webglcontextlost', onContextLost);
    dom.addEventListener('webglcontextrestored', onContextRestored);

    this.disposables.push({
      dispose: () => {
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerdown', onPointerDown);
        dom.removeEventListener('pointerup', onPointerUp);
        dom.removeEventListener('webglcontextlost', onContextLost);
        dom.removeEventListener('webglcontextrestored', onContextRestored);
      },
    });
  }

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 240);
    const height = Math.max(this.container.clientHeight, 200);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private animate = (): void => {
    if (this.isDisposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const delta = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    const elapsed = (now - this.startTime) / 1000;

    if (this.coreCrystal) {
      this.coreCrystal.rotation.y += delta * 0.65;
      this.coreCrystal.position.y = 2.65 + Math.sin(elapsed * 1.8) * 0.14;
    }
    if (this.coreInnerRing) {
      this.coreInnerRing.rotation.x = Math.sin(elapsed * 0.7) * 0.45 + 0.5;
      this.coreInnerRing.rotation.y -= delta * 0.85;
    }
    if (this.coreOuterRing) {
      this.coreOuterRing.rotation.z += delta * 0.35;
    }

    // Animate 8 agent station heads
    for (const rig of this.agentRigs.values()) {
      const isSelected = this.selectedId === rig.agentId;
      rig.rotor.rotation.y += delta * (isSelected ? 1.8 : 0.75);
      rig.rotor.position.y = 1.85 + Math.sin(elapsed * 2.1 + rig.worldPos.x) * 0.08;
    }

    // Gently orbit inner architecture layer satellites
    for (const mod of this.moduleRigs) {
      const angle = mod.baseAngle + elapsed * 0.08;
      mod.group.position.x = Math.cos(angle) * 4.6;
      mod.group.position.z = Math.sin(angle) * 4.6;
      mod.group.position.y = 0.45 + Math.sin(elapsed * 1.9 + mod.baseAngle) * 0.07;
    }

    // Advance neural conduit data packets
    for (const pkt of this.packets) {
      pkt.progress = (pkt.progress + delta * pkt.speed) % 1;
      pkt.curve.getPointAt(pkt.progress, pkt.mesh.position);
    }

    if (this.isTransitioningCamera) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, 5.2, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, 5.2, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, 5.2, delta);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.desiredTarget.x, 5.2, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.desiredTarget.y, 5.2, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.desiredTarget.z, 5.2, delta);

      if (this.camera.position.distanceTo(this.desiredCamPos) < 0.06) {
        this.isTransitioningCamera = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  private exposeTestHook(): void {
    (window as unknown as Record<string, unknown>).__CODEGENESIS_3D__ = {
      isSoftwareGl: this.isSoftwareGl,
      setPreset: (preset: CameraPreset, agentId?: AgentId) => this.setCameraPreset(preset, agentId),
      selectAgent: (agentId: AgentId) => {
        this.selectedId = agentId;
        this.setCameraPreset('agent', agentId);
        const def = AGENT_DEFINITIONS.find((d) => d.id === agentId);
        if (def) {
          this.onSelectCallback?.({ kind: 'agent', id: agentId, label: `${def.stepOrder}. ${def.name}` });
        }
      },
      getSceneSummary: () => ({
        agentCount: this.agentRigs.size,
        moduleCount: this.moduleRigs.length,
        cameraPosition: this.camera.position.toArray(),
        selectedId: this.selectedId,
      }),
      afterDraw: (cb?: () => void) =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            try {
              const gl = this.renderer.getContext() as WebGL2RenderingContext;
              if (typeof gl.fenceSync === 'function') {
                const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
                if (sync) {
                  gl.flush();
                  gl.deleteSync(sync);
                }
              }
            } catch {
              // Ignore if WebGL1 context
            }
            setTimeout(() => {
              cb?.();
              resolve();
            }, 80);
          });
        }),
    };
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
