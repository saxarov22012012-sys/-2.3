# Character models

The game bundles four local GLB character models from **Vuena / free-low-poly-characters-cc0**:

- `hero.glb` ← `GLB/blocky_01_hero.glb`
- `knight.glb` ← `GLB/blocky_03_knight.glb`
- `robot.glb` ← `GLB/blocky_08_robot.glb`
- `zombie.glb` ← `GLB/blocky_09_zombie.glb`

Source: https://github.com/Vuena/free-low-poly-characters-cc0
Source revision: `2c7dcbfcbbc7ebd977e2713c8effc4a635acd363`.

These files are released under **CC0 1.0 Universal (public domain)**. The complete CC0 legal text is in `LICENSE-CC0.txt`, and the pack-specific dedication is in `LICENSE-PACK.txt`. The pack permits copying, modification, distribution and commercial use without permission or attribution. Credit is provided here as good practice.

Each self-contained GLB contains its mesh, skeleton, palette textures and ten animations: `idle`, `walk`, `run`, `jump`, `fall`, `wave`, `punch`, `death`, `cheer`, and `dance`. No external textures or remote runtime assets are required.

The game only redistributes these four files from the free CC0 sample pack. It does not redistribute the pack's paid characters or FBX files. The models are not covered by the repository's MIT license; their CC0 dedication applies instead.

# Weapon models

The first-person firearm models are full GLB files from the **Arsenal pack by Sint.fyi**:

- `weapon-pistol.glb` ← `compact-pistol.glb`
- `weapon-smg.glb` ← `drum-submachine-gun.glb`
- `weapon-rifle.glb` ← `classic-assault-rifle.glb`
- `weapon-shotgun.glb` ← `pump-shotgun.glb`

Source: https://github.com/inhabitants/sint-3d
License: **Creative Commons Attribution 4.0 International (CC BY 4.0)**.
Attribution and change notice: `ARSENAL-ATTRIBUTION.txt`.
License text: https://creativecommons.org/licenses/by/4.0/legalcode.txt

The molotov is a separate local GLB, `molotov.glb`, adapted from **Molotov Cocktail** by **LiliumLetifer** through the Cam-Strike/Overbuilt project. Its source and CC BY 4.0 attribution are recorded in `ARSENAL-ATTRIBUTION.txt`.

The game normalizes their orientation and scale at runtime and applies skin tinting to the firearms while retaining the source normal and metallic/roughness textures. The molotov keeps its source textures with scene-adjusted PBR materials and the game's animated flames. All model and texture files are local; no remote runtime assets are required.
