import * as THREE from 'three';
import { ARMS_SEQUENCE, MODES, WEAPONS, getWeaponSkin } from './data.js';
import { CharacterAnimator, CharacterModelLibrary } from './characterModels.js';

const UP = new THREE.Vector3(0, 1, 0);
const rand = (min, max) => min + Math.random() * (max - min);
const distance2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const formatTime = (seconds) => String(Math.max(0, Math.ceil(seconds))).padStart(2, '0');

export class ArenaGame {
  constructor(container, options, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.mode = MODES[options.mode] ? options.mode : 'tdm';
    this.selectedWeapon = WEAPONS[options.weapon] ? options.weapon : 'pistol';
    this.ownedWeapons = Array.isArray(options.ownedWeapons) ? [...options.ownedWeapons] : ['pistol'];
    this.selectedSkins = options.selectedSkins && typeof options.selectedSkins === 'object' ? options.selectedSkins : {};
    this.sensitivity = Number(options.sensitivity) || 1;
    this.volume = THREE.MathUtils.clamp(Number(options.volume) || 0, 0, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07101d);
    this.scene.fog = new THREE.Fog(0x07101d, 28, 68);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 100);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.id = 'arena-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.container.appendChild(this.renderer.domElement);

    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.worldShootables = [];
    this.obstacles = [];
    this.bots = [];
    this.botId = 0;
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.listeners = [];
    this.keys = Object.create(null);

    this.playerSpawn = new THREE.Vector3(0, 0, 12);
    this.player = {
      position: this.playerSpawn.clone(),
      yaw: 0,
      pitch: 0,
      health: 100,
      alive: true,
      verticalVelocity: 0,
      onGround: true,
    };
    this.playerRespawnTimer = 0;
    this.mapName = 'Dust 2';
    this.bombSites = [
      { id: 'A', position: new THREE.Vector3(-13, 0, -12) },
      { id: 'B', position: new THREE.Vector3(13, 0, -12) },
    ];
    this.bombSite = this.bombSites[0].position;
    this.bombSiteId = 'A';
    this.bombPlanted = false;
    this.bombTimer = 45;
    this.defuseProgress = 0;
    this.bombMesh = null;

    this.currentWeapon = this.mode === 'arms' ? ARMS_SEQUENCE[0] : this.selectedWeapon;
    this.armsStage = 0;
    this.ammo = 0;
    this.reserve = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.shotCooldown = 0;
    this.inputLock = 0.35;
    this.mouseDown = false;
    this.touchDevice = Boolean(options.touchDevice);
    this.touchMove = { x: 0, y: 0 };
    this.touchFire = false;
    this.touchJumpQueued = false;
    this.dragging = false;
    this.pointerLocked = false;
    this.ignoreMouseUntil = 0;
    this.lastMouseX = 0;
    this.lastMouseY = 0;

    this.running = true;
    this.paused = false;
    this.scoreboardVisible = false;
    this.destroyed = false;
    this.kills = 0;
    this.deaths = 0;
    this.scorePlayer = 0;
    this.scoreEnemy = 0;
    this.timeLeft = this.mode === 'bomb' ? 90 : this.mode === 'arms' ? 300 : 180;
    this.message = '';
    this.messageTimer = 0;
    this.hudTimer = 0;
    this.walkTime = 0;

    this.audioContext = null;
    this.masterGain = null;
    this.characterModels = new CharacterModelLibrary();
    this.characterModelLoads = 0;
    this.characterModelErrors = 0;

    this.buildWorld();
    this.buildPlayer();
    this.spawnBots();
    this.resetWeapon();
    this.bindEvents();
    this.resize();
    this.updateCamera();
    this.emitHud();
    this.loadCharacterModels();
    this.animate = this.animate.bind(this);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push([target, type, handler, options]);
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    this.listen(window, 'resize', () => this.resize());
    this.listen(window, 'keydown', (event) => {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyR', 'KeyE', 'Tab'].includes(event.code)) {
        event.preventDefault();
      }
      if (event.code === 'Escape') {
        if (!event.repeat && this.running && !this.destroyed) this.requestExit();
        return;
      }
      if (event.code === 'KeyP') {
        if (!event.repeat && this.running && !this.destroyed) this.togglePause();
        return;
      }
      if (event.code === 'Tab') {
        if (!event.repeat && this.running && !this.paused && !this.destroyed) this.setScoreboardVisible(true);
        return;
      }
      if (!this.running || this.paused) return;
      if (!event.repeat && event.code === 'KeyR') this.startReload();
      if (!event.repeat && event.code === 'KeyE') this.interact();
      if (!event.repeat && event.code === 'Digit1') this.switchWeapon('pistol');
      if (!event.repeat && event.code === 'Digit2') this.switchWeapon('smg');
      if (!event.repeat && event.code === 'Digit3') this.switchWeapon('rifle');
      this.keys[event.code] = true;
    });
    this.listen(window, 'keyup', (event) => {
      if (event.code === 'Tab') {
        event.preventDefault();
        this.setScoreboardVisible(false);
      }
      this.keys[event.code] = false;
    });
    this.listen(window, 'blur', () => {
      this.keys = Object.create(null);
      this.mouseDown = false;
      this.dragging = false;
      this.resetTouchInput();
      this.setScoreboardVisible(false);
    });
    this.listen(canvas, 'mousedown', (event) => {
      if (event.button !== 0 || !this.running || this.paused) return;
      this.ensureAudio();
      this.mouseDown = true;
      this.dragging = true;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
      this.requestLock();
    });
    this.listen(window, 'mouseup', (event) => {
      if (event.button === 0) {
        this.mouseDown = false;
        this.dragging = false;
      }
    });
    this.listen(window, 'mousemove', (event) => {
      if (!this.running || this.paused || !this.player.alive) return;
      let dx = 0;
      let dy = 0;
      if (document.pointerLockElement === canvas) {
        if (performance.now() < this.ignoreMouseUntil) return;
        dx = THREE.MathUtils.clamp(event.movementX || 0, -120, 120);
        dy = THREE.MathUtils.clamp(event.movementY || 0, -120, 120);
      } else if (this.dragging) {
        dx = event.clientX - this.lastMouseX;
        dy = event.clientY - this.lastMouseY;
        this.lastMouseX = event.clientX;
        this.lastMouseY = event.clientY;
      } else {
        return;
      }
      const sensitivity = 0.0022 * this.sensitivity;
      this.player.yaw -= dx * sensitivity;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sensitivity, -1.35, 1.35);
    });
    this.listen(document, 'pointerlockchange', () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === canvas;
      if (this.pointerLocked) {
        this.dragging = false;
        this.ignoreMouseUntil = performance.now() + 180;
      } else if (wasLocked && this.running && !this.paused && !this.destroyed) {
        // Some browsers consume Esc when leaving pointer lock. Treat that as an exit request too.
        this.requestExit();
      }
      this.callbacks.onLockChange?.(this.pointerLocked);
    });
    this.listen(canvas, 'contextmenu', (event) => event.preventDefault());
  }

  requestLock() {
    if (!this.running || this.paused || this.destroyed || this.touchDevice) return;
    this.ignoreMouseUntil = performance.now() + 180;
    try {
      this.renderer.domElement.focus();
      const result = this.renderer.domElement.requestPointerLock?.();
      if (result?.catch) result.catch(() => {});
    } catch {
      // Drag-to-look remains available when pointer lock is blocked by a browser or iframe.
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  buildWorld() {
    // Dust 2–style sandbox: warm sand, long lanes and two bomb sites.
    this.scene.background.set(0x8c9aa0);
    this.scene.fog.color.set(0x8c9aa0);
    this.scene.fog.near = 35;
    this.scene.fog.far = 80;
    const hemisphere = new THREE.HemisphereLight(0xffe0b0, 0x6b5940, 1.8);
    this.scene.add(hemisphere);
    const sun = new THREE.DirectionalLight(0xffd39a, 2.4);
    sun.position.set(12, 22, 10);
    this.scene.add(sun);

    const floorColor = 0xa98e62;
    const wallColor = 0xb99b6d;
    const darkSand = 0x806b4e;
    const lightSand = 0xd0b783;
    this.addBox([40, 0.2, 40], [0, -0.1, 0], floorColor, false, true);
    this.addBox([40, 4, 0.5], [0, 2, -20], wallColor);
    this.addBox([40, 4, 0.5], [0, 2, 20], wallColor);
    this.addBox([0.5, 4, 40], [-20, 2, 0], wallColor);
    this.addBox([0.5, 4, 40], [20, 2, 0], wallColor);

    // Long A lane on the left.
    this.addBox([1, 3, 10], [-9, 1.5, 4], wallColor);
    this.addBox([5, 2, 1], [-14, 1, -2], darkSand);
    this.addBox([3, 1.5, 2], [-16, 0.75, -7], darkSand);
    this.addBox([2, 2, 2], [-8, 1, -12], darkSand);

    // Mid with a small raised platform and cover.
    this.addBox([5, 1, 4], [0, 0.5, 2], lightSand);
    this.addBox([2, 2, 2], [-4, 1, 5], darkSand);
    this.addBox([2, 2, 2], [4, 1, -2], darkSand);

    // Tunnels and B site on the right.
    this.addBox([1, 3, 10], [9, 1.5, 4], wallColor);
    this.addBox([4, 2, 1], [14, 1, -3], darkSand);
    this.addBox([3, 1.5, 2], [16, 0.75, -7], darkSand);
    this.addBox([2, 2, 2], [8, 1, -12], darkSand);

    // Spawn cover keeps the first view open.
    this.addBox([3, 1.5, 2], [-5, 0.75, 11], darkSand);
    this.addBox([3, 1.5, 2], [5, 0.75, 11], darkSand);

    // Mid arch and the Tunnels entrance make the three lanes recognizable.
    this.addBox([1, 3, 1], [-3.5, 1.5, -5], wallColor);
    this.addBox([1, 3, 1], [3.5, 1.5, -5], wallColor);
    this.addBox([8, 0.7, 1], [0, 3.35, -5], lightSand, false, true);
    this.addBox([1, 3, 1], [11, 1.5, -6], wallColor);
    this.addBox([1, 3, 1], [17, 1.5, -6], wallColor);
    this.addBox([7, 0.7, 1], [14, 3.35, -6], wallColor, false, true);

    // Wooden crates along Long A and Tunnels B.
    this.addCrate([-17.5, 0.75, -12], [2, 1.5, 2]);
    this.addCrate([-17.5, 0.75, -16], [2, 1.5, 2]);
    this.addCrate([17.5, 0.75, -12], [2, 1.5, 2]);

    for (const site of this.bombSites) {
      const color = site.id === 'A' ? 0xf27a1a : 0xf2c14e;
      this.addBox([5, 0.04, 5], [site.position.x, 0.03, site.position.z], color, false, false);
      this.makeGroundLabel(site.id, site.position.clone().add(new THREE.Vector3(0, 0.065, 0)), site.id === 'A' ? '#fff0c2' : '#fff4cf', 3.2);
      this.makeTextSprite(`ЗОНА ${site.id}`, site.position.clone().add(new THREE.Vector3(0, 2.4, 0)), site.id === 'A' ? '#ffb15c' : '#ffe08a', 4.8);
    }
    this.makeTextSprite('LONG A', new THREE.Vector3(-14, 2.5, 5), '#f4d49a', 4.0);
    this.makeTextSprite('MID', new THREE.Vector3(0, 3.2, 2), '#f4d49a', 3.0);
    this.makeTextSprite('TUNNELS B', new THREE.Vector3(14, 2.5, 5), '#f4d49a', 4.6);
    this.addBox([4, 0.03, 3], [0, 0.02, 13], 0x315f73, false, false);
    this.makeTextSprite('СВОЙ СПАВН', new THREE.Vector3(0, 1.8, 15), '#65c9f2', 4.2);

    const grid = new THREE.GridHelper(40, 40, 0x8f7654, 0x6f5d45);
    grid.position.y = 0.012;
    grid.material.transparent = true;
    grid.material.opacity = 0.18;
    this.world.add(grid);
  }

  addBox(size, position, color, solid = true, shootable = true) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.04 }),
    );
    mesh.position.set(...position);
    mesh.castShadow = solid;
    mesh.receiveShadow = true;
    this.world.add(mesh);
    if (shootable) this.worldShootables.push(mesh);
    if (solid) {
      this.obstacles.push({
        minX: position[0] - size[0] / 2,
        maxX: position[0] + size[0] / 2,
        minZ: position[2] - size[2] / 2,
        maxZ: position[2] + size[2] / 2,
        height: position[1] + size[1] / 2,
      });
    }
    return mesh;
  }

  addCrate(position, size) {
    this.addBox(size, position, 0x9a7348);
    const [width, height, depth] = size;
    const [x, y, z] = position;
    const frontZ = z + depth / 2 + 0.025;
    const trimColor = 0x5f4932;
    this.addBox([width + 0.04, 0.08, 0.08], [x, y + height / 2 - 0.12, frontZ], trimColor, false, false);
    this.addBox([width + 0.04, 0.08, 0.08], [x, y - height / 2 + 0.12, frontZ], trimColor, false, false);
    this.addBox([0.08, height, 0.08], [x - width / 2 + 0.12, y, frontZ], trimColor, false, false);
    this.addBox([0.08, height, 0.08], [x + width / 2 - 0.12, y, frontZ], trimColor, false, false);
  }

  makeGroundLabel(text, position, color, scale = 3) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = 'bold 180px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(text, canvas.width / 2, canvas.height / 2 + 8);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(scale, scale),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(position);
    mesh.renderOrder = 2;
    this.world.add(mesh);
    return mesh;
  }

  makeTextSprite(text, position, color, scale = 5) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = 'bold 38px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = '#000000';
    context.shadowBlur = 10;
    context.fillStyle = color;
    context.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.position.copy(position);
    sprite.scale.set(scale, scale / 4, 1);
    sprite.renderOrder = 10;
    this.world.add(sprite);
    return sprite;
  }

  buildPlayer() {
    const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    hitMaterial.colorWrite = false;
    this.playerHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7), hitMaterial);
    this.playerHitbox.userData.player = true;
    this.scene.add(this.playerHitbox);

    this.weaponGroup = new THREE.Group();
    this.camera.add(this.weaponGroup);
    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }),
    );
    this.muzzleFlash.position.set(0.34, -0.18, -1.08);
    this.muzzleFlash.visible = false;
    this.camera.add(this.muzzleFlash);
    this.flashTimer = 0;
    this.updateWeaponModel();
  }

  updateWeaponModel() {
    if (!this.weaponGroup) return;
    while (this.weaponGroup.children.length) {
      const child = this.weaponGroup.children.pop();
      child.geometry?.dispose();
      child.material?.dispose();
    }
    const data = WEAPONS[this.currentWeapon];
    const skin = getWeaponSkin(this.currentWeapon, this.selectedSkins);
    const material = new THREE.MeshStandardMaterial({ color: skin?.color ?? data.color, roughness: 0.42, metalness: 0.35 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x172231, roughness: 0.65, metalness: 0.25 });
    const length = this.currentWeapon === 'rifle' ? 0.72 : 0.55;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, length), material);
    body.position.z = -length / 2;
    this.weaponGroup.add(body);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.28), darkMaterial);
    barrel.position.set(0, 0.02, -length - 0.12);
    this.weaponGroup.add(barrel);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.14), darkMaterial);
    grip.position.set(0, -0.17, -0.12);
    grip.rotation.x = -0.18;
    this.weaponGroup.add(grip);
    this.weaponGroup.position.set(0.32, -0.25, -0.72);
    this.weaponGroup.scale.setScalar(0.72);
  }

  spawnBots() {
    if (this.mode === 'duel') {
      this.spawnBot(1, new THREE.Vector3(0, 0, -16));
      return;
    }
    if (this.mode !== 'arms') {
      this.spawnBot(0, new THREE.Vector3(-6, 0, 14));
      this.spawnBot(0, new THREE.Vector3(6, 0, 14));
    }
    this.spawnBot(1, new THREE.Vector3(-12, 0, -15));
    this.spawnBot(1, new THREE.Vector3(0, 0, -16));
    this.spawnBot(1, new THREE.Vector3(12, 0, -15));
  }

  spawnBot(team, position) {
    const bot = {
      id: ++this.botId,
      team,
      group: new THREE.Group(),
      meshes: [],
      health: 100,
      kills: 0,
      deaths: 0,
      dead: false,
      respawnTimer: 0,
      spawn: position.clone(),
      cooldown: rand(0.3, 1),
      think: 0,
      target: null,
      avoidanceTimer: 0,
      avoidanceSign: 1,
      modelId: 'hero',
      model: null,
      animator: null,
      deathTimer: 0,
      fallbackMaterials: new Set(),
    };
    const modelIds = team === 0 ? ['hero', 'knight'] : ['robot', 'zombie'];
    bot.modelId = modelIds[(bot.id - 1) % modelIds.length];
    const color = team === 0 ? 0x42a9ef : 0xf04f45;
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
    const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x172231, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 16), material);
    body.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), material);
    head.position.y = 1.52;
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.65), darkMaterial);
    gun.position.set(0.34, 1.0, -0.36);
    for (const mesh of [body, head, gun]) {
      mesh.castShadow = true;
      mesh.userData.bot = bot;
      bot.meshes.push(mesh);
      bot.fallbackMaterials.add(mesh.material);
      bot.group.add(mesh);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.43, 0.53, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    bot.group.add(ring);
    bot.group.position.copy(position);
    this.scene.add(bot.group);
    this.bots.push(bot);
  }

  loadCharacterModels() {
    return Promise.all(this.bots.map(async (bot) => {
      try {
        const { model, animations } = await this.characterModels.create(bot.modelId);
        if (this.destroyed || !this.bots.includes(bot)) return;
        this.attachCharacterModel(bot, model, animations);
      } catch (error) {
        this.characterModelErrors += 1;
        console.warn(`Could not load character model ${bot.modelId}; keeping the fallback mesh.`, error);
      }
    })).catch((error) => {
      this.characterModelErrors += 1;
      console.warn('Could not initialize character models; keeping fallback meshes.', error);
    });
  }

  attachCharacterModel(bot, model, animations) {
    bot.model = model;
    bot.animator = new CharacterAnimator(model, animations);
    bot.group.add(model);
    this.playBotAnimation(bot, bot.dead ? 'death' : 'idle', bot.dead);

    // Keep the original meshes as raycast hitboxes, but hide their fallback art.
    for (const material of bot.fallbackMaterials) {
      material.transparent = true;
      material.opacity = 0;
      material.depthWrite = false;
      material.colorWrite = false;
      material.needsUpdate = true;
    }
    this.characterModelLoads += 1;
  }

  playBotAnimation(bot, name, once = false) {
    bot.animator?.play(name, once);
  }

  resetWeapon() {
    const data = WEAPONS[this.currentWeapon];
    this.ammo = data.magazine;
    this.reserve = data.reserve;
    this.reloading = false;
    this.reloadTimer = 0;
    this.shotCooldown = 0.2;
    this.updateWeaponModel();
  }

  switchWeapon(weaponId) {
    if (!this.running || this.paused || !this.player.alive || this.mode === 'arms') return;
    if (!this.ownedWeapons.includes(weaponId) || !WEAPONS[weaponId]) return;
    this.currentWeapon = weaponId;
    this.resetWeapon();
    this.showMessage(WEAPONS[weaponId].name, 1.5);
    this.emitHud();
  }

  startReload() {
    if (!this.running || this.paused || !this.player.alive || this.reloading) return;
    const data = WEAPONS[this.currentWeapon];
    if (this.ammo >= data.magazine || this.reserve <= 0) return;
    this.reloading = true;
    this.reloadTimer = 1.35;
    this.showMessage('Перезарядка...', 1.35);
  }

  finishReload() {
    const data = WEAPONS[this.currentWeapon];
    const needed = data.magazine - this.ammo;
    const loaded = Math.min(needed, this.reserve);
    this.ammo += loaded;
    this.reserve -= loaded;
    this.reloading = false;
  }

  shoot() {
    if (!this.running || this.paused || !this.player.alive || this.reloading || this.shotCooldown > 0) return;
    const data = WEAPONS[this.currentWeapon];
    if (this.ammo <= 0) {
      this.startReload();
      return;
    }
    this.ammo -= 1;
    this.shotCooldown = data.rate;
    this.playTone('player');
    this.muzzleFlash.visible = true;
    this.flashTimer = 0.055;

    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(direction);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    direction.addScaledVector(right, rand(-data.spread, data.spread));
    direction.addScaledVector(up, rand(-data.spread, data.spread));
    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 100;
    const hits = this.raycaster.intersectObjects(this.getRaycastObjects(false), false);
    const hit = this.firstValidHit(hits, null);
    if (hit) {
      const bot = hit.object.userData.bot;
      if (bot && !bot.dead && bot.team !== 0) {
        this.playTone('hit');
        this.damageBot(bot, data.damage, 'player');
      }
    }
    this.emitHud();
  }

  getRaycastObjects(includePlayer) {
    this.scene.updateMatrixWorld(true);
    const objects = [...this.worldShootables];
    for (const bot of this.bots) {
      if (!bot.dead) objects.push(...bot.meshes);
    }
    if (includePlayer && this.player.alive) objects.push(this.playerHitbox);
    return objects;
  }

  firstValidHit(hits, shooter) {
    for (const hit of hits) {
      const bot = hit.object.userData.bot;
      if (bot === shooter || (bot && bot.dead)) continue;
      if (hit.object.userData.player && !this.player.alive) continue;
      return hit;
    }
    return null;
  }

  botFire(bot, target) {
    if (!this.running || this.paused || !this.isTargetValid(target)) return;
    this.playTone('bot');
    const origin = bot.group.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const targetPosition = this.getTargetPosition(target).clone();
    targetPosition.y += 1.0;
    const direction = targetPosition.sub(origin).normalize();
    direction.x += rand(-0.025, 0.025);
    direction.y += rand(-0.018, 0.018);
    direction.z += rand(-0.025, 0.025);
    direction.normalize();
    this.raycaster.set(origin, direction);
    this.raycaster.far = 45;
    const hits = this.raycaster.intersectObjects(this.getRaycastObjects(true), false);
    const hit = this.firstValidHit(hits, bot);
    if (!hit) return;
    const hitBot = hit.object.userData.bot;
    if (target === 'player' && hit.object.userData.player) {
      this.damagePlayer(rand(7, 13), bot);
    } else if (target !== 'player' && hitBot === target) {
      this.damageBot(target, rand(7, 13), bot);
    }
  }

  setTouchMove(x, y) {
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible) {
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      return;
    }
    const length = Math.hypot(x, y);
    if (length < 0.12) {
      this.touchMove.x = 0;
      this.touchMove.y = 0;
      return;
    }
    const scale = length > 1 ? 1 / length : 1;
    this.touchMove.x = x * scale;
    this.touchMove.y = y * scale;
  }

  setTouchFire(active) {
    if (!active) {
      this.touchFire = false;
      return;
    }
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible) return;
    this.ensureAudio();
    this.touchFire = true;
  }

  queueTouchJump() {
    if (this.running && !this.paused && this.player.alive && !this.scoreboardVisible) this.touchJumpQueued = true;
  }

  lookTouch(dx, dy) {
    if (!this.running || this.paused || !this.player.alive || this.scoreboardVisible) return;
    const sensitivity = 0.004 * this.sensitivity;
    this.player.yaw -= dx * sensitivity;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sensitivity, -1.35, 1.35);
  }

  toggleTouchScoreboard() {
    if (!this.running || this.paused) return;
    this.setScoreboardVisible(!this.scoreboardVisible);
  }

  resetTouchInput() {
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.touchFire = false;
    this.touchJumpQueued = false;
  }

  updatePlayer(dt) {
    if (!this.player.alive) return;
    const forward = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0) + this.touchMove.y;
    const strafe = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0) + this.touchMove.x;
    const direction = new THREE.Vector3(strafe, 0, -forward);
    if (direction.lengthSq() > 1) direction.normalize();
    direction.applyAxisAngle(UP, this.player.yaw);
    const speed = this.keys.ShiftLeft || this.keys.ShiftRight ? 2.4 : 5.2;
    const moving = direction.lengthSq() > 0;
    if (moving) {
      this.movePlayer(direction.x * speed * dt, direction.z * speed * dt);
      this.walkTime += dt * speed;
    }

    if ((this.keys.Space || this.touchJumpQueued) && this.player.onGround) {
      this.player.verticalVelocity = 5.5;
      this.player.onGround = false;
      this.touchJumpQueued = false;
    }
    this.player.verticalVelocity -= 9.8 * dt;
    this.player.position.y += this.player.verticalVelocity * dt;
    const ground = this.getGroundHeight(this.player.position.x, this.player.position.z);
    if (this.player.position.y <= ground && this.player.verticalVelocity <= 0) {
      this.player.position.y = ground;
      this.player.verticalVelocity = 0;
      this.player.onGround = true;
    } else {
      this.player.onGround = false;
    }
    this.updateCamera(moving ? Math.sin(this.walkTime * 2.5) * 0.018 : 0);
  }

  movePlayer(dx, dz) {
    const position = this.player.position;
    const nextX = THREE.MathUtils.clamp(position.x + dx, -19.4, 19.4);
    if (!this.collides(nextX, position.z, position.y, 0.35)) position.x = nextX;
    const nextZ = THREE.MathUtils.clamp(position.z + dz, -19.4, 19.4);
    if (!this.collides(position.x, nextZ, position.y, 0.35)) position.z = nextZ;
  }

  moveBot(bot, dx, dz) {
    const position = bot.group.position;
    const nextX = THREE.MathUtils.clamp(position.x + dx, -19.4, 19.4);
    if (!this.collides(nextX, position.z, 0, 0.35)) position.x = nextX;
    const nextZ = THREE.MathUtils.clamp(position.z + dz, -19.4, 19.4);
    if (!this.collides(position.x, nextZ, 0, 0.35)) position.z = nextZ;
  }

  collides(x, z, y, radius) {
    return this.obstacles.some((obstacle) => (
      y < obstacle.height - 0.05
      && x > obstacle.minX - radius
      && x < obstacle.maxX + radius
      && z > obstacle.minZ - radius
      && z < obstacle.maxZ + radius
    ));
  }

  getGroundHeight(x, z) {
    let height = 0;
    for (const obstacle of this.obstacles) {
      if (x >= obstacle.minX && x <= obstacle.maxX && z >= obstacle.minZ && z <= obstacle.maxZ) {
        height = Math.max(height, obstacle.height);
      }
    }
    return height;
  }

  updateCamera(bob = 0) {
    this.camera.position.set(
      this.player.position.x,
      this.player.position.y + 1.65 + bob,
      this.player.position.z,
    );
    this.camera.rotation.x = this.player.pitch;
    this.camera.rotation.y = this.player.yaw;
    this.camera.rotation.z = 0;
    this.playerHitbox.position.set(this.player.position.x, this.player.position.y + 0.9, this.player.position.z);
    this.playerHitbox.visible = this.player.alive;
    this.weaponGroup.visible = this.player.alive;
    this.weaponGroup.position.y = -0.25 + bob * 0.5;
  }

  updateBots(dt) {
    for (const bot of this.bots) {
      // Mixers must keep running during the death animation as well.
      bot.animator?.update(dt);
      if (bot.dead) continue;
      bot.cooldown -= dt;
      bot.think -= dt;
      bot.avoidanceTimer = Math.max(0, bot.avoidanceTimer - dt);
      if (bot.think <= 0 || !this.isTargetValid(bot.target)) {
        bot.target = this.getTargetForBot(bot);
        bot.think = rand(0.25, 0.5);
      }
      const target = bot.target;
      if (!this.isTargetValid(target)) {
        this.playBotAnimation(bot, 'idle');
        continue;
      }
      const targetPosition = this.getTargetPosition(target);
      let movePosition = targetPosition;
      let siteDistance = 9999;
      if (this.mode === 'bomb' && this.bombPlanted && bot.team === 1) {
        movePosition = this.bombSite;
        siteDistance = distance2D(bot.group.position, this.bombSite);
      }
      const targetDistance = distance2D(bot.group.position, targetPosition);
      const moveDistance = distance2D(bot.group.position, movePosition);
      const shouldDefuse = siteDistance < 2.2;
      let moving = false;

      if (moveDistance > 6 && !shouldDefuse) {
        const direction = movePosition.clone().sub(bot.group.position);
        direction.y = 0;
        direction.normalize();
        if (bot.avoidanceTimer > 0) {
          direction.set(-direction.z, 0, direction.x).multiplyScalar(bot.avoidanceSign);
        }
        const oldX = bot.group.position.x;
        const oldZ = bot.group.position.z;
        this.moveBot(bot, direction.x * 3.1 * dt, direction.z * 3.1 * dt);
        const moved = Math.hypot(bot.group.position.x - oldX, bot.group.position.z - oldZ);
        moving = moved > 0.0001;
        if (moved < 0.0001 && bot.avoidanceTimer <= 0) {
          bot.avoidanceTimer = 0.65;
          bot.avoidanceSign *= -1;
        }
      }

      this.playBotAnimation(bot, moving ? 'walk' : 'idle');
      const look = targetPosition.clone().sub(bot.group.position);
      look.y = 0;
      if (look.lengthSq() > 0.01) bot.group.rotation.y = Math.atan2(-look.x, -look.z);
      if (targetDistance < 24 && bot.cooldown <= 0 && !shouldDefuse) {
        this.botFire(bot, target);
        bot.cooldown = rand(0.65, 1.1);
      }
      if (!this.running) return;
    }
  }

  isTargetValid(target) {
    if (target === 'player') return this.player.alive;
    return Boolean(target && !target.dead && this.bots.includes(target));
  }

  getTargetPosition(target) {
    return target === 'player' ? this.player.position : target.group.position;
  }

  getTargetForBot(bot) {
    const candidates = [];
    if (this.player.alive && bot.team !== 0) candidates.push('player');
    for (const other of this.bots) {
      if (other !== bot && !other.dead && other.team !== bot.team) candidates.push(other);
    }
    if (!candidates.length) return null;
    let nearest = null;
    let bestDistance = Infinity;
    for (const candidate of candidates) {
      const distance = bot.group.position.distanceToSquared(this.getTargetPosition(candidate));
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = candidate;
      }
    }
    return nearest;
  }

  damageBot(bot, amount, attacker) {
    if (bot.dead || !this.running) return;
    bot.health -= amount;
    if (bot.health <= 0) {
      bot.health = 0;
      bot.dead = true;
      bot.deathTimer = 2;
      bot.group.visible = true;
      this.playBotAnimation(bot, 'death', true);
      bot.respawnTimer = this.mode === 'bomb' ? 8 : 3;
      this.onBotKilled(bot, attacker);
    }
  }

  onBotKilled(bot, attacker) {
    if (!this.running) return;
    const killerTeam = attacker === 'player' ? 0 : attacker?.team ?? -1;
    bot.deaths += 1;
    if (attacker === 'player') this.kills += 1;
    else if (attacker && typeof attacker === 'object') attacker.kills += 1;
    if (this.mode === 'tdm' || this.mode === 'duel') {
      if (killerTeam === 0) this.scorePlayer += 1;
      if (killerTeam === 1) this.scoreEnemy += 1;
    }
    if (this.mode === 'arms' && attacker === 'player') {
      if (this.armsStage >= ARMS_SEQUENCE.length - 1) {
        this.endGame(true);
        return;
      }
      this.armsStage += 1;
      this.currentWeapon = ARMS_SEQUENCE[this.armsStage];
      this.resetWeapon();
      this.showMessage(`Новое оружие: ${WEAPONS[this.currentWeapon].name}`, 3);
    } else if (attacker === 'player') {
      this.showMessage('Убийство!', 1.5);
    }
    if (this.mode === 'tdm') this.checkTdmScore();
    else if (this.mode === 'duel') this.checkDuelScore();
    this.emitHud();
  }

  damagePlayer(amount, attacker) {
    if (!this.player.alive || !this.running) return;
    this.player.health = Math.max(0, this.player.health - amount);
    if (this.player.health <= 0) this.onPlayerKilled(attacker);
    this.emitHud();
  }

  onPlayerKilled(attacker) {
    if (!this.player.alive) return;
    this.player.alive = false;
    this.player.health = 0;
    this.deaths += 1;
    if (attacker && typeof attacker === 'object') attacker.kills += 1;
    this.mouseDown = false;
    this.resetTouchInput();
    this.playerHitbox.visible = false;
    this.weaponGroup.visible = false;
    if (this.mode === 'tdm' || this.mode === 'duel') {
      this.scoreEnemy += 1;
      if (this.mode === 'tdm') this.checkTdmScore();
      else this.checkDuelScore();
      if (!this.running) return;
    }
    if (this.mode === 'bomb') {
      this.endGame(false);
      return;
    }
    this.playerRespawnTimer = 2.5;
    this.showMessage('Ты погиб. Возрождение через несколько секунд...', 2.5);
  }

  respawnPlayer() {
    this.player.alive = true;
    this.player.health = 100;
    this.player.position.copy(this.playerSpawn);
    this.player.yaw = 0;
    this.player.pitch = 0;
    this.player.verticalVelocity = 0;
    this.player.onGround = true;
    this.playerHitbox.visible = true;
    this.weaponGroup.visible = true;
    this.inputLock = 0.5;
    this.updateCamera();
    this.showMessage('Возрождение!', 1.5);
  }

  respawnBot(bot) {
    if (!this.running || !bot.dead) return;
    bot.dead = false;
    bot.health = 100;
    bot.deathTimer = 0;
    bot.group.visible = true;
    this.playBotAnimation(bot, 'idle');
    bot.group.position.copy(bot.spawn).add(new THREE.Vector3(rand(-1.5, 1.5), 0, rand(-1.5, 1.5)));
    bot.target = null;
    bot.think = 0;
    bot.avoidanceTimer = 0;
    bot.cooldown = rand(0.2, 0.8);
  }

  checkTdmScore() {
    if (this.scorePlayer >= 20) this.endGame(true);
    else if (this.scoreEnemy >= 20) this.endGame(false);
  }

  checkDuelScore() {
    const target = MODES.duel.scoreToWin;
    if (this.scorePlayer >= target) this.endGame(true);
    else if (this.scoreEnemy >= target) this.endGame(false);
  }

  timeExpired() {
    if ((this.mode === 'tdm' || this.mode === 'duel') && this.scorePlayer > this.scoreEnemy) this.endGame(true);
    else this.endGame(false);
  }

  interact() {
    if (this.mode !== 'bomb' || !this.running || this.paused || !this.player.alive) return;
    if (this.bombPlanted) {
      const distance = distance2D(this.player.position, this.bombSite);
      this.showMessage(distance < 3.5 ? 'Бомба уже заложена. Защищай зону!' : 'Подойди к заложенной бомбе.', 2);
      return;
    }
    const nearbySite = this.bombSites.find((site) => distance2D(this.player.position, site.position) < 3.5);
    if (nearbySite) {
      this.bombSite = nearbySite.position;
      this.bombSiteId = nearbySite.id;
      this.bombPlanted = true;
      this.bombTimer = 45;
      this.defuseProgress = 0;
      this.createBomb();
      this.showMessage(`Бомба заложена в зоне ${nearbySite.id}! Защищай 45 секунд.`, 4);
    } else {
      this.showMessage('Подойди к зоне A или B и нажми E.', 2);
    }
  }

  createBomb() {
    this.bombMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xf21f18, emissive: 0x8f0905, emissiveIntensity: 1.2 }),
    );
    this.bombMesh.position.copy(this.bombSite).add(new THREE.Vector3(0, 0.4, 0));
    const light = new THREE.PointLight(0xff2418, 1.5, 5);
    this.bombMesh.add(light);
    this.world.add(this.bombMesh);
  }

  updateMode(dt) {
    if (this.mode !== 'bomb') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.timeExpired();
      return;
    }
    if (!this.bombPlanted) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) this.endGame(false);
      return;
    }
    this.bombTimer -= dt;
    if (this.bombTimer <= 0) {
      this.endGame(true);
      return;
    }
    const defusing = this.bots.some((bot) => (
      !bot.dead && bot.team === 1 && distance2D(bot.group.position, this.bombSite) < 2.4
    ));
    if (defusing) {
      this.defuseProgress += dt;
      if (this.defuseProgress >= 4) this.endGame(false);
    } else {
      this.defuseProgress = Math.max(0, this.defuseProgress - dt);
    }
  }

  update(dt) {
    this.inputLock = Math.max(0, this.inputLock - dt);
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.messageTimer = Math.max(0, this.messageTimer - dt);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.muzzleFlash.visible = this.flashTimer > 0;
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.finishReload();
    }

    this.updatePlayer(dt);
    this.updateBots(dt);
    if (!this.running) return;
    this.updateMode(dt);
    if (!this.running) return;

    if (!this.player.alive) {
      this.playerRespawnTimer -= dt;
      if (this.playerRespawnTimer <= 0 && this.mode !== 'bomb') this.respawnPlayer();
    }
    for (const bot of this.bots) {
      if (bot.dead) {
        if (bot.deathTimer > 0) {
          bot.deathTimer = Math.max(0, bot.deathTimer - dt);
          if (bot.deathTimer === 0) bot.group.visible = false;
        }
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) this.respawnBot(bot);
      }
    }
    if ((this.mouseDown || this.touchFire) && this.inputLock <= 0 && this.player.alive) this.shoot();
    this.updateCamera();
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.emitHud();
      this.hudTimer = 0.1;
    }
  }

  animate() {
    if (this.destroyed) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.running && !this.paused) this.update(dt);
    if (!this.destroyed) this.renderer.render(this.scene, this.camera);
    if (!this.destroyed) this.animationFrame = requestAnimationFrame(this.animate);
  }

  showMessage(text, duration = 2) {
    this.message = text;
    this.messageTimer = duration;
    this.emitHud();
  }

  setScoreboardVisible(visible) {
    const next = Boolean(visible);
    if (this.scoreboardVisible === next) return;
    this.scoreboardVisible = next;
    if (next) this.resetTouchInput();
    this.emitHud();
  }

  getScoreboardData() {
    const rows = [{
      name: 'Вы',
      team: 0,
      kills: this.kills,
      deaths: this.deaths,
      health: Math.ceil(this.player.health),
      alive: this.player.alive,
      isPlayer: true,
    }, ...this.bots.map((bot) => ({
      name: `Бот ${bot.id}`,
      team: bot.team,
      kills: bot.kills,
      deaths: bot.deaths,
      health: Math.ceil(bot.health),
      alive: !bot.dead,
      isPlayer: false,
    }))];
    return {
      mode: MODES[this.mode].name,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
      timeLeft: formatTime(this.timeLeft),
      rows,
    };
  }

  getHudData() {
    let objective = '';
    let score = '';
    if (this.mode === 'bomb') {
      if (this.bombPlanted) {
        objective = `Зона ${this.bombSiteId}: защищи бомбу от разминирования.`;
        score = `ВЗРЫВ ${formatTime(this.bombTimer)}`;
      } else {
        objective = 'Dust 2: выбери зону A или B и нажми E рядом с ней.';
        score = `ЗАКЛАДКА ${formatTime(this.timeLeft)}`;
      }
    } else if (this.mode === 'tdm' || this.mode === 'duel') {
      objective = this.mode === 'duel'
        ? `Один на один с одним ботом. Первый до ${MODES.duel.scoreToWin} убийств побеждает.`
        : 'Синие — своя команда. Красные — противники. До 20 очков.';
      score = `${this.scorePlayer} : ${this.scoreEnemy} · ${formatTime(this.timeLeft)}`;
    } else {
      objective = 'Каждое убийство даёт следующее оружие.';
      score = `ЭТАП ${this.armsStage + 1} / ${ARMS_SEQUENCE.length}`;
    }
    const weapon = WEAPONS[this.currentWeapon];
    return {
      mode: `${this.mapName} · ${MODES[this.mode].name}`,
      objective,
      score,
      health: Math.ceil(this.player.health),
      alive: this.player.alive,
      weapon: weapon.shortName,
      ammo: this.reloading ? 'ПЕРЕЗАРЯДКА...' : `${this.ammo} / ${this.reserve}`,
      message: this.messageTimer > 0 ? this.message : '',
      kills: this.kills,
      deaths: this.deaths,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
      scoreboardVisible: this.scoreboardVisible,
      scoreboard: this.scoreboardVisible ? this.getScoreboardData() : null,
    };
  }

  emitHud() {
    if (!this.destroyed) this.callbacks.onHud?.(this.getHudData());
  }

  togglePause() {
    if (!this.running) return;
    this.setScoreboardVisible(false);
    this.paused = !this.paused;
    this.keys = Object.create(null);
    this.resetTouchInput();
    this.mouseDown = false;
    this.dragging = false;
    if (this.paused) this.exitLock();
    else this.requestLock();
    this.callbacks.onPause?.(this.paused);
  }

  requestExit() {
    if (!this.running || this.destroyed) return;
    this.setScoreboardVisible(false);
    this.resetTouchInput();
    this.running = false;
    this.exitLock();
    this.callbacks.onExit?.();
  }

  endGame(won) {
    if (!this.running) return;
    this.setScoreboardVisible(false);
    this.resetTouchInput();
    this.running = false;
    this.mouseDown = false;
    this.exitLock();
    this.callbacks.onEnd?.({
      won,
      mode: this.mode,
      kills: this.kills,
      deaths: this.deaths,
      scorePlayer: this.scorePlayer,
      scoreEnemy: this.scoreEnemy,
    });
  }

  ensureAudio() {
    if (!this.audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      this.audioContext = new AudioContextClass();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.audioContext.destination);
    }
    if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
    return this.audioContext;
  }

  setVolume(value) {
    this.volume = THREE.MathUtils.clamp(value, 0, 1);
    if (this.masterGain) this.masterGain.gain.value = this.volume;
  }

  playTone(kind) {
    const context = this.ensureAudio();
    if (!context || !this.masterGain) return;
    const now = context.currentTime;
    const duration = kind === 'hit' ? 0.05 : kind === 'bot' ? 0.065 : 0.08;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = kind === 'hit' ? 'square' : 'sawtooth';
    const startFrequency = kind === 'hit' ? 650 : kind === 'bot' ? 110 : 150;
    oscillator.frequency.setValueAtTime(startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(kind === 'hit' ? 240 : 45, now + duration);
    gain.gain.setValueAtTime(kind === 'bot' ? 0.10 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    this.scoreboardVisible = false;
    this.resetTouchInput();
    cancelAnimationFrame(this.animationFrame);
    for (const [target, type, handler, options] of this.listeners) {
      target.removeEventListener(type, handler, options);
    }
    this.listeners = [];
    this.exitLock();
    this.scene.traverse((object) => {
      object.geometry?.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          material.map?.dispose();
          material.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    if (this.audioContext) this.audioContext.close().catch(() => {});
  }
}
