// Apply a portrait fit at the camera so touch picking and projection stay aligned.
import { OrbitControls as Controls } from './vendor/three/examples/jsm/controls/OrbitControls.js';

export class OrbitControls extends Controls {
  constructor(camera, element) {
    super(camera, element);
    if (!camera.isPerspectiveCamera) return;
    const dock = document.querySelector('.shape-dock');
    const baseZoom = camera.zoom;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    const fit = (animate = false) => {
      cancelAnimationFrame(frame);
      const shape = dock.querySelector('.selected')?.dataset.shape;
      const aspect = innerWidth / innerHeight;
      let scale = 1;
      if (aspect < 1 && innerWidth <= 760) {
        const widthRatio = { tree: 0.485, ring: 0.595, heart: 0.78, cloud: 0.57 };
        const heightFit = shape === 'tree' ? Math.min(1,Math.max(0.65,(innerHeight - 303) / (0.66 * innerHeight))) : 1;
        scale = Math.min(1, aspect / (widthRatio[shape] || aspect), heightFit);
      }
      const start = camera.zoom;
      const goal = baseZoom * scale;
      const set = zoom => {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      };
      if (!animate || reduced.matches || Math.abs(start-goal) < 0.001) {
        set(goal);
        return;
      }
      const begin = performance.now();
      function move(now) {
        const t = Math.min(1,Math.max(0,(now - begin) / 650));
        set(start + (goal - start) * t*t*(3-2*t));
        if (t < 1) frame = requestAnimationFrame(move);
      }
      frame = requestAnimationFrame(move);
    };
    const resize = () => fit();
    const observer = new MutationObserver(() => fit(true));
    observer.observe(dock,{subtree:true,attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',resize);
    this.releaseFit = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize',resize);
    };
    fit();
  }
  dispose() {
    this.releaseFit?.();
    super.dispose();
  }
}
