# Asset credits

The [MIT licence](LICENSE) covers the project code. Separate terms apply to the assets below. Keep these credits, licence notices and descriptions of changes when sharing the assets or adaptations.

## Facial capture — noncommercial use only

`src/assets/expressions.bin.gz` contains adapted motion from [Multiface](https://github.com/facebookresearch/multiface), © Meta Platforms, Inc. and affiliates. Cheng-hsin Wuu et al., [Multiface – A Dataset for Neural Face Rendering](https://doi.org/10.48550/arXiv.2207.11243), 2022. Fourteen expressions and one blink were aligned, resampled, separated from jaw motion, transferred to the boxer, quantized, blended and retimed.

The data and adaptations are licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) ([full licence](licenses/Multiface.txt)). The offline HTML embeds the data even when captured expressions are disabled. Commercial use of this material requires separate permission. No endorsement is implied.

## Skin textures

`src/assets/skin.webp` and `src/assets/dermis.webp` use the colour and normal maps from [Infinite, 3D Head Scan](https://sketchfab.com/3d-models/head-lee-perry-smith-4d07eb2030db4406bc7eee971d1d3a97) by Lee Perry-Smith, Infinite-Realities ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)). The maps were cropped, converted to WebP, remapped to the boxer and blended with procedural shading.

The source maps came from the [Separable SSS distribution](https://github.com/iryoku/separable-sss/tree/master/Demo/Media/Head) ([licence](https://github.com/iryoku/separable-sss/blob/master/LICENSE.txt)). Uses Separable SSS. Copyright (C) 2011 by Jorge Jimenez and Diego Gutierrez.

## Character and anatomy

The remaining data in `src/assets/` are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

- **Character** — Head and shoulders adapted from [Human Base Meshes v1.4.1](https://www.blender.org/download/demo-files/) by Blender Studio and community contributors ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). The meshes were reshaped and fitted for animation.
- **Anatomy** — [BodyParts3D release 3.0](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/README_e.html), © The Database Center for Life Science, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([licence update](https://dbarchive.biosciencedbc.jp/update_histories/180)). Selected skull, dental, neck and soft tissue meshes were simplified, fitted, shaded and animated.
- **Lower jaw** — [MARGO v0.5.0](https://doi.org/10.5281/zenodo.10170185), © 2023 Demetrios Halazonetis, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The mandible was reshaped, fused with the BodyParts3D dental region, remeshed, shaded and animated.

The offline build includes these notices and the licences for Three.js (MIT), Inter and Barlow Condensed (SIL OFL 1.1).
