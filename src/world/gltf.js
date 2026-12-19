// loaders for the slimmed models (tools/slim-assets.mjs): meshopt geometry and KTX2 textures
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const ktx2 = new KTX2Loader().setTranscoderPath('basis/');   // the renderer must call ktx2.detectSupport first
export const gltfLoader = () => new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
