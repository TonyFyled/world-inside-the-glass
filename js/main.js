import { SceneManager } from './modules/SceneManager.js';

const canvas = document.getElementById('scene-canvas');
const uiRoot = document.getElementById('ui-root');

const manager = new SceneManager(canvas, uiRoot);

// Expose handle cleanly for diagnostics & inspection
window.__WORLD_APP__ = manager;

window.addEventListener('beforeunload', () => manager.dispose());
