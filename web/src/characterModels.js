import { AnimationClip, AnimationMixer, LoopOnce, LoopRepeat } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import heroUrl from './assets/models/hero.glb?url';
import knightUrl from './assets/models/knight.glb?url';
import robotUrl from './assets/models/robot.glb?url';
import zombieUrl from './assets/models/zombie.glb?url';
import soldierUrl from './assets/models/soldier.glb?url';

const sources = {
  hero: heroUrl,
  knight: knightUrl,
  robot: robotUrl,
  zombie: zombieUrl,
  soldier: soldierUrl,
};

// Per-model placement fixes. The game's bot groups face -Z; this pack's
// native forward axis already matches it, unlike the other character packs.
const modelSettings = {
  soldier: { rotationY: 0, scale: 1 },
};

/** Maps arbitrary clip names to the idle/walk/death set the game uses. */
function normalizeAnimations(animations) {
  const names = new Set(animations.map((clip) => clip.name));
  if (names.has('idle') && names.has('walk') && names.has('death')) return animations;
  const find = (keyword) => animations.find((clip) => clip.name.toLowerCase().includes(keyword));
  const idle = find('idle') || animations[0];
  const walk = find('walk') || find('run') || idle;
  const death = find('death') || find('die');
  const rename = (clip, name) => new AnimationClip(name, clip.duration, clip.tracks);
  const normalized = [rename(idle, 'idle'), rename(walk, 'walk')];
  if (death) normalized.push(rename(death, 'death'));
  return normalized;
}

/** A small animation controller for one independently cloned character. */
export class CharacterAnimator {
  constructor(model, animations) {
    this.mixer = new AnimationMixer(model);
    this.actions = new Map();
    this.current = null;
    this.currentName = '';

    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
  }

  play(name, once = false) {
    const action = this.actions.get(name) || this.actions.get('idle');
    if (!action || action === this.current) return;

    action.reset();
    action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(1);

    if (this.current) {
      action.crossFadeFrom(this.current, 0.12, false);
    } else {
      action.fadeIn(0.12);
    }
    action.play();
    this.current = action;
    this.currentName = name;
  }

  update(dt) {
    this.mixer.update(dt);
  }
}

export class CharacterModelLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.assets = new Map();
  }

  load(id) {
    const source = sources[id];
    if (!source) return Promise.reject(new Error(`Unknown character model: ${id}`));
    if (!this.assets.has(id)) {
      const request = this.loader.loadAsync(source).catch((error) => {
        this.assets.delete(id);
        throw error;
      });
      this.assets.set(id, request);
    }
    return this.assets.get(id);
  }

  async create(id) {
    const gltf = await this.load(id);
    const model = cloneSkeleton(gltf.scene);
    const settings = modelSettings[id] || {};
    model.name = `character-${id}`;
    model.rotation.y = settings.rotationY ?? Math.PI;
    if (settings.scale) model.scale.setScalar(settings.scale);
    model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
      // Skinned mesh bounds can change while the clips play.
      object.frustumCulled = false;
    });
    return { model, animations: normalizeAnimations(gltf.animations) };
  }
}
