import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildTerrainGroup, getTerrainHeight } from './terrain.js';
import { createSkyDome, createStarfield, createLightingRig, createWeatherSystem } from './environment.js';
import { buildEntityMesh } from './builders.js';

export class WorldViewer {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.2, 600);
    this.camera.position.set(34, 22, 38);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 135;
    this.controls.target.set(0, 4, 0);

    // First-person & WASD state
    this.fpsMode = false;
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = -0.15;
    this.isPointerDragging = false;
    this.pointerDownPos = { x: 0, y: 0 };

    // Scene state
    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'ExportableWorld';
    this.scene.add(this.worldGroup);

    this.entityMeshes = new Map(); // entityId -> Group
    this.animatedEntities = [];
    this.waterMesh = null;
    this.skyDome = null;
    this.starfield = null;
    this.lightingRig = null;
    this.weatherSys = null;
    this.selectionBox = null;
    this.selectedEntityId = null;
    this.sceneSpec = null;

    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.rafId = null;

    this._bindEvents();
    this.resize();
    this._animate();
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this._onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const code = e.code;
      this.keys.add(code);
      if (code === 'KeyF') {
        this.setFpsMode(!this.fpsMode);
      } else if (code === 'KeyR') {
        this.resetCamera();
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this._onPointerDown = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      if (this.fpsMode) {
        this.isPointerDragging = true;
        if (document.pointerLockElement !== this.canvas && e.button === 0 && !e.shiftKey) {
          this.canvas.requestPointerLock?.();
        }
      }
    };

    this._onPointerMove = (e) => {
      if (!this.fpsMode) return;
      if (document.pointerLockElement === this.canvas || this.isPointerDragging) {
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        this.yaw -= dx * 0.0028;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0024, -1.25, 1.25);
        this._applyFpsCameraRotation();
      }
    };

    this._onPointerUp = (e) => {
      this.isPointerDragging = false;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 6 && e.button === 0) {
        this._pickObjectAt(e.clientX, e.clientY);
      }
    };

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  _applyFpsCameraRotation() {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
  }

  setFpsMode(enabled) {
    this.fpsMode = Boolean(enabled);
    this.controls.enabled = !this.fpsMode;

    if (this.fpsMode) {
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.yaw = euler.y;
      this.pitch = THREE.MathUtils.clamp(euler.x, -1.1, 1.1);
      const groundY = this.sceneSpec
        ? getTerrainHeight(this.camera.position.x, this.camera.position.z, this.sceneSpec.terrain)
        : 0;
      const minY = Math.max(groundY + 2.5, (this.sceneSpec?.terrain?.waterLevel ?? -1) + 2.2);
      if (this.camera.position.y > 26 || this.camera.position.y < minY) {
        this.camera.position.y = minY + 1.5;
      }
    } else if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }

    this.callbacks.onModeChange?.(this.fpsMode);
  }

  resetCamera() {
    if (this.fpsMode) this.setFpsMode(false);
    this.camera.position.set(34, 22, 38);
    this.controls.target.set(0, 4, 0);
    this.controls.update();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const width = Math.max(300, parent.clientWidth);
    const height = Math.max(280, parent.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  loadScene(sceneSpec) {
    this.sceneSpec = sceneSpec;
    this.clearScene();

    // Sky & Fog
    this.skyDome = createSkyDome(sceneSpec.lighting);
    this.scene.add(this.skyDome.skyMesh);

    this.starfield = createStarfield(900);
    this.starfield.visible = Boolean(sceneSpec.lighting?.stars || sceneSpec.lighting?.timeOfDay === 'night');
    this.scene.add(this.starfield);

    this.scene.fog = new THREE.FogExp2(
      new THREE.Color(sceneSpec.atmosphere?.fogColor || '#9dc7df'),
      sceneSpec.atmosphere?.fogDensity ?? 0.008
    );

    // Lighting
    this.lightingRig = createLightingRig(sceneSpec.lighting);
    this.scene.add(this.lightingRig.group);

    // Terrain & Water
    const { group: terrainGroup, waterMesh } = buildTerrainGroup(sceneSpec);
    this.waterMesh = waterMesh;
    this.worldGroup.add(terrainGroup);

    // Buildings & Objects
    (sceneSpec.buildings || []).forEach((b) => this._spawnEntity(b, 'building'));
    (sceneSpec.objects || []).forEach((o) => this._spawnEntity(o, 'object'));

    // Weather
    this.weatherSys = createWeatherSystem(sceneSpec.weather);
    if (this.weatherSys.points) {
      this.scene.add(this.weatherSys.points);
    }

    this.selectEntity(null);
    this.resetCamera();
  }

  clearScene() {
    this.selectEntity(null);
    this.entityMeshes.clear();
    this.animatedEntities = [];

    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }

    if (this.skyDome) {
      this.scene.remove(this.skyDome.skyMesh);
      this.skyDome = null;
    }
    if (this.starfield) {
      this.scene.remove(this.starfield);
      this.starfield = null;
    }
    if (this.lightingRig) {
      this.scene.remove(this.lightingRig.group);
      this.lightingRig = null;
    }
    if (this.weatherSys?.points) {
      this.scene.remove(this.weatherSys.points);
      this.weatherSys = null;
    }
    this.waterMesh = null;
  }

  _spawnEntity(entity, kind) {
    const meshGroup = buildEntityMesh(entity, kind, this.sceneSpec);
    const x = entity.position?.x ?? 0;
    const z = entity.position?.z ?? 0;

    // Auto-ground entities whose y is near 0 unless aerial
    const isAerial = ['flying_car', 'cloud', 'floating_island'].includes(entity.type);
    const terrainY = getTerrainHeight(x, z, this.sceneSpec.terrain);
    let y = entity.position?.y ?? 0;
    if (!isAerial && Math.abs(y) < 0.05) {
      y = entity.type === 'boat' ? this.sceneSpec.terrain.waterLevel : terrainY;
      entity.position.y = Math.round(y * 100) / 100;
    }

    meshGroup.position.set(x, y, z);
    meshGroup.userData.baseY = y;
    meshGroup.userData.baseX = x;
    meshGroup.userData.baseZ = z;
    meshGroup.userData.seedOffset = (entity.seed || 1) * 0.01;

    this.worldGroup.add(meshGroup);
    this.entityMeshes.set(entity.id, meshGroup);
    if (Object.keys(meshGroup.userData.animParts || {}).length > 0 || entity.animated) {
      this.animatedEntities.push(meshGroup);
    }
    return meshGroup;
  }

  addEntity(entity, kind) {
    if (!this.sceneSpec) return;
    if (kind === 'building') this.sceneSpec.buildings.push(entity);
    else this.sceneSpec.objects.push(entity);
    this._spawnEntity(entity, kind);
    this.selectEntity(entity.id);
  }

  removeEntity(entityId) {
    const mesh = this.entityMeshes.get(entityId);
    if (mesh) {
      this.worldGroup.remove(mesh);
      this.entityMeshes.delete(entityId);
      this.animatedEntities = this.animatedEntities.filter((m) => m !== mesh);
    }
    if (this.sceneSpec) {
      this.sceneSpec.buildings = this.sceneSpec.buildings.filter((b) => b.id !== entityId);
      this.sceneSpec.objects = this.sceneSpec.objects.filter((o) => o.id !== entityId);
    }
    if (this.selectedEntityId === entityId) {
      this.selectEntity(null);
    }
  }

  updateEntityTransform(entityId, updates) {
    const mesh = this.entityMeshes.get(entityId);
    const record = this.findEntitySpec(entityId);
    if (!mesh || !record) return;

    const { entity } = record;
    if (updates.position) {
      entity.position = { ...entity.position, ...updates.position };
      mesh.position.set(entity.position.x, entity.position.y, entity.position.z);
      mesh.userData.baseX = entity.position.x;
      mesh.userData.baseY = entity.position.y;
      mesh.userData.baseZ = entity.position.z;
    }
    if (updates.scale !== undefined) {
      entity.scale = updates.scale;
      mesh.scale.setScalar(entity.scale);
    }
    if (updates.rotationY !== undefined) {
      entity.rotationY = updates.rotationY;
      mesh.rotation.y = entity.rotationY;
    }

    if (updates.color !== undefined || updates.emissive !== undefined) {
      if (updates.color !== undefined) entity.color = updates.color;
      if (updates.emissive !== undefined) entity.emissive = updates.emissive;
      this.rebuildEntity(entityId);
    }

    this._refreshSelectionBox();
  }

  regenerateEntity(entityId) {
    const record = this.findEntitySpec(entityId);
    if (!record) return;
    record.entity.seed = Math.floor(Math.random() * 99999) + 1;
    this.rebuildEntity(entityId);
  }

  rebuildEntity(entityId) {
    const record = this.findEntitySpec(entityId);
    if (!record) return;
    const oldMesh = this.entityMeshes.get(entityId);
    if (oldMesh) {
      this.worldGroup.remove(oldMesh);
      this.animatedEntities = this.animatedEntities.filter((m) => m !== oldMesh);
    }
    this._spawnEntity(record.entity, record.kind);
    this.selectEntity(entityId);
  }

  findEntitySpec(entityId) {
    if (!this.sceneSpec) return null;
    const b = this.sceneSpec.buildings.find((item) => item.id === entityId);
    if (b) return { entity: b, kind: 'building' };
    const o = this.sceneSpec.objects.find((item) => item.id === entityId);
    if (o) return { entity: o, kind: 'object' };
    return null;
  }

  _pickObjectAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(mouse, this.camera);
    const meshes = Array.from(this.entityMeshes.values());
    const hits = this.raycaster.intersectObjects(meshes, true);

    if (hits.length > 0) {
      let node = hits[0].object;
      while (node && !node.userData.entityId) {
        node = node.parent;
      }
      if (node?.userData?.entityId) {
        this.selectEntity(node.userData.entityId);
        return;
      }
    }
    this.selectEntity(null);
  }

  selectEntity(entityId) {
    this.selectedEntityId = entityId;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox = null;
    }

    if (entityId && this.entityMeshes.has(entityId)) {
      const target = this.entityMeshes.get(entityId);
      this.selectionBox = new THREE.BoxHelper(target, 0x22d3ee);
      this.scene.add(this.selectionBox);
      this.callbacks.onSelectEntity?.(this.findEntitySpec(entityId));
    } else {
      this.callbacks.onSelectEntity?.(null);
    }
  }

  _refreshSelectionBox() {
    if (this.selectionBox && this.selectedEntityId && this.entityMeshes.has(this.selectedEntityId)) {
      this.selectionBox.setFromObject(this.entityMeshes.get(this.selectedEntityId));
    }
  }

  applyEnvironmentUpdates(partialSpec) {
    if (!this.sceneSpec) return;
    if (partialSpec.lighting) {
      Object.assign(this.sceneSpec.lighting, partialSpec.lighting);
      this.lightingRig?.applyLighting(this.sceneSpec.lighting);
      if (this.skyDome) {
        this.skyDome.uniforms.topColor.value.set(this.sceneSpec.lighting.skyTopColor);
        this.skyDome.uniforms.bottomColor.value.set(this.sceneSpec.lighting.skyBottomColor);
      }
      if (this.starfield) {
        this.starfield.visible = Boolean(
          this.sceneSpec.lighting.stars || this.sceneSpec.lighting.timeOfDay === 'night'
        );
      }
    }

    if (partialSpec.atmosphere) {
      Object.assign(this.sceneSpec.atmosphere, partialSpec.atmosphere);
      if (this.scene.fog) {
        this.scene.fog.color.set(this.sceneSpec.atmosphere.fogColor);
        this.scene.fog.density = this.sceneSpec.atmosphere.fogDensity;
      }
    }

    if (partialSpec.weather) {
      Object.assign(this.sceneSpec.weather, partialSpec.weather);
      if (this.weatherSys?.points) this.scene.remove(this.weatherSys.points);
      this.weatherSys = createWeatherSystem(this.sceneSpec.weather);
      if (this.weatherSys.points) this.scene.add(this.weatherSys.points);
    }

    if (partialSpec.terrain) {
      Object.assign(this.sceneSpec.terrain, partialSpec.terrain);
      // Rebuild terrain group cleanly if ground/water changed
      const oldTerrain = this.worldGroup.getObjectByName('TerrainSystem');
      if (oldTerrain) this.worldGroup.remove(oldTerrain);
      const { group: terrainGroup, waterMesh } = buildTerrainGroup(this.sceneSpec);
      this.waterMesh = waterMesh;
      this.worldGroup.add(terrainGroup);
    }
  }

  exportGLTF(binary = true) {
    return new Promise((resolve, reject) => {
      const exporter = new GLTFExporter();
      exporter.parse(
        this.worldGroup,
        (result) => resolve(result),
        (err) => reject(err),
        { binary }
      );
    });
  }

  _updateMovement(dt) {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    if (!this.fpsMode) forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 28 : 14) * dt;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);
    if (this.keys.has('Space') || this.keys.has('KeyE')) move.y += 1;
    if (this.keys.has('KeyQ') || this.keys.has('KeyC')) move.y -= 1;

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      this.camera.position.add(move);
      if (!this.fpsMode) {
        this.controls.target.add(move);
      } else if (this.sceneSpec && !this.keys.has('Space') && !this.keys.has('KeyE')) {
        const groundY = getTerrainHeight(
          this.camera.position.x,
          this.camera.position.z,
          this.sceneSpec.terrain
        );
        const floorY = Math.max(groundY, this.sceneSpec.terrain.waterLevel) + 2.2;
        if (this.camera.position.y < floorY) {
          this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, floorY, 0.25);
        }
      }
    }
  }

  _animate() {
    this.rafId = requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this._updateMovement(dt);

    if (!this.fpsMode) {
      this.controls.update();
    }

    // Animate water gently
    if (this.waterMesh) {
      this.waterMesh.position.y =
        this.waterMesh.userData.baseY + Math.sin(elapsed * 1.4) * 0.09;
    }

    // Animate weather particles
    if (this.weatherSys) {
      this.weatherSys.update(dt, elapsed);
    }

    // Animate objects & buildings
    for (const mesh of this.animatedEntities) {
      const parts = mesh.userData.animParts || {};
      const off = mesh.userData.seedOffset || 0;

      if (parts.blades) parts.blades.rotation.z += dt * 1.25;
      if (parts.spin) parts.spin.rotation.y += dt * 1.1;
      if (parts.orb) parts.orb.position.y = 15.2 + Math.sin(elapsed * 2 + off) * 0.25;
      if (parts.pulse) {
        const s = 1 + Math.sin(elapsed * 3.5 + off) * 0.1;
        parts.pulse.scale.set(s, s, s);
      }
      if (parts.bob) {
        mesh.position.y = mesh.userData.baseY + Math.sin(elapsed * 1.8 + off) * 0.16;
        mesh.rotation.z = Math.sin(elapsed * 1.4 + off) * 0.04;
      }
      if (parts.hover) {
        if (mesh.userData.entityType === 'flying_car') {
          const angle = elapsed * 0.35 + off * 4;
          const r = 18 + (off * 40) % 24;
          const nx = Math.cos(angle) * r;
          const nz = Math.sin(angle) * r;
          mesh.position.set(nx, mesh.userData.baseY + Math.sin(elapsed * 2 + off) * 0.6, nz);
          mesh.rotation.y = -angle;
        } else {
          mesh.position.y = mesh.userData.baseY + Math.sin(elapsed * 1.1 + off) * 0.55;
        }
      }
      if (parts.drift) {
        mesh.position.x = ((mesh.userData.baseX + elapsed * 0.8 + 65) % 130) - 65;
      }
    }

    if (this.selectionBox && this.selectedEntityId && this.entityMeshes.has(this.selectedEntityId)) {
      this.selectionBox.setFromObject(this.entityMeshes.get(this.selectedEntityId));
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.renderer.dispose();
  }
}
