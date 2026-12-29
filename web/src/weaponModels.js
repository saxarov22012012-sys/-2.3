import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import pistolUrl from './assets/models/weapon-pistol.glb?url';
import smgUrl from './assets/models/weapon-smg.glb?url';
import rifleUrl from './assets/models/weapon-rifle.glb?url';

const sources = {
  pistol: pistolUrl,
  smg: smgUrl,
  rifle: rifleUrl,
};

// The Arsenal models point along +Z. Rotate them to the game's -Z forward axis,
// then normalize them to a consistent first-person size.
const layouts = {
  pistol: { length: 0.95, y: -0.12, z: -0.25 },
  smg: { length: 1.25, y: -0.12, z: -0.33 },
  rifle: { length: 1.80, y: -0.12, z: -0.48 },
};

const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'displacementMap', 'alphaMap'];
const skinMapFragment = `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  float detail = dot( sampledDiffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  float detailLevel = clamp( pow( max( detail, 0.001 ), 0.45 ) * 1.15 + 0.10, 0.0, 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( detailLevel ), 0.65 );
  diffuseColor.a *= sampledDiffuseColor.a;
#endif
`;

function texturedMaterial(source, skinColor) {
  const material = source.clone();
  for (const slot of textureSlots) {
    if (source[slot]) material[slot] = source[slot].clone();
  }
  material.color.set(skinColor);
  material.emissive?.set(skinColor);
  if ('emissiveIntensity' in material) material.emissiveIntensity = 0.025;
  material.userData.taktikaOwnedTextureSlots = textureSlots.filter((slot) => source[slot]);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', skinMapFragment);
  };
  material.customProgramCacheKey = () => 'taktika-weapon-skin-v1';
  material.needsUpdate = true;
  return material;
}

function materialRole(weaponId, objectName) {
  const name = objectName.toLowerCase();
  if (weaponId === 'pistol') {
    if (name === 'black' || name === 'black2' || name === 'metal') return 'skin';
    if (name === 'wood' || name === 'darkwood') return 'polymer';
    return 'metal';
  }
  if (weaponId === 'smg') {
    if (name === 'darkmetal') return 'skin';
    if (name === 'black') return 'polymer';
    return 'metal';
  }
  if (name === 'darkmetal' || name === 'main' || name === 'mainlight') return 'skin';
  if (name === 'black' || name === 'wood' || name === 'darkwood') return 'polymer';
  return 'metal';
}

/** Loads and normalizes the local, textured weapon meshes. */
export class WeaponModelLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.assets = new Map();
  }

  has(id) {
    return Boolean(sources[id]);
  }

  load(id) {
    const source = sources[id];
    if (!source) return Promise.reject(new Error(`Unknown weapon model: ${id}`));
    if (!this.assets.has(id)) {
      const request = this.loader.loadAsync(source).catch((error) => {
        this.assets.delete(id);
        throw error;
      });
      this.assets.set(id, request);
    }
    return this.assets.get(id);
  }

  async create(id, skinColor) {
    const gltf = await this.load(id);
    const layout = layouts[id];
    const asset = cloneSkeleton(gltf.scene);
    asset.rotation.y = Math.PI;
    asset.updateMatrixWorld(true);

    let bounds = new THREE.Box3().setFromObject(asset);
    const sourceLength = bounds.getSize(new THREE.Vector3()).z;
    const scale = layout.length / sourceLength;
    asset.scale.setScalar(scale);
    asset.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(asset);
    const center = bounds.getCenter(new THREE.Vector3());
    asset.position.set(-center.x, -center.y + layout.y, -center.z + layout.z);
    asset.updateMatrixWorld(true);

    const skinMaterial = new THREE.MeshPhysicalMaterial({
      color: skinColor,
      roughness: 0.24,
      metalness: 0.62,
      clearcoat: 0.35,
      clearcoatRoughness: 0.24,
      emissive: skinColor,
      emissiveIntensity: 0.025,
    });
    const metalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x26313d,
      roughness: 0.24,
      metalness: 0.82,
      clearcoat: 0.18,
      clearcoatRoughness: 0.3,
    });
    const polymerMaterial = new THREE.MeshStandardMaterial({ color: 0x35414a, roughness: 0.72, metalness: 0.08 });
    const materials = { skin: skinMaterial, metal: metalMaterial, polymer: polymerMaterial };

    asset.traverse((object) => {
      if (!object.isMesh) return;
      // Each visible copy owns its geometry, materials and textures, so switching
      // weapons can dispose it without invalidating the cached source asset.
      object.geometry = object.geometry.clone();
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
      object.material = sourceMaterials.map((material) => {
        if (material?.map) return texturedMaterial(material, skinColor);
        const role = materialRole(id, object.name || material?.name || '');
        return materials[role];
      });
      if (!Array.isArray(object.material) || object.material.length === 1) {
        object.material = Array.isArray(object.material) ? object.material[0] : object.material;
      }
      object.castShadow = false;
      object.receiveShadow = false;
    });

    const group = new THREE.Group();
    group.name = `${id}-model`;
    group.userData.weaponId = id;
    group.add(asset);
    group.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(group);
    const middle = bounds.getCenter(new THREE.Vector3());
    group.userData.muzzleLocal = new THREE.Vector3(0, middle.y, bounds.min.z);
    return group;
  }
}
